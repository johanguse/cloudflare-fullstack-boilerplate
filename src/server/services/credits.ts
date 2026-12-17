import { and, eq, gte, type SQL, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { DBInstance } from "../db";
import * as userSchema from "../db/schema/auth";
import * as schema from "../db/schema/billing";
import type { AppConfig } from "../lib/config";
import type { AppEnv } from "../lib/types";
import { sendLowBalanceEmail } from "./email";
import { getNotificationPrefs } from "./notification-prefs";
import { getUserLocale } from "./user-locale";

export const LOW_CREDIT_NOTIFY_THRESHOLD = 10;

export async function getBalance(
	db: DBInstance,
	userId: string,
): Promise<number> {
	const sub = await db
		.select({ balance: schema.subscriptions.creditBalance })
		.from(schema.subscriptions)
		.where(eq(schema.subscriptions.userId, userId))
		.get();
	return sub?.balance ?? 0;
}

export async function hasEnoughCredits(
	db: DBInstance,
	userId: string,
	required: number,
): Promise<boolean> {
	const balance = await getBalance(db, userId);
	return balance >= required;
}

// D1 rejects interactive transactions (`BEGIN`), so every balance change is a
// single `db.batch()`: D1 runs a batch as one implicit transaction and rolls the
// whole batch back if any statement fails (e.g. a duplicate idempotency key).

function nowSeconds(): number {
	return Math.floor(Date.now() / 1000);
}

function isIdempotencyConflict(error: unknown): boolean {
	// drizzle wraps the D1 error, so check the cause's message too.
	const cause = (error as { cause?: unknown } | null)?.cause;
	const text = `${error instanceof Error ? error.message : ""} ${
		cause instanceof Error ? cause.message : ""
	}`;
	return text.includes("UNIQUE") && text.includes("idempotency_key");
}

async function findByIdempotencyKey(db: DBInstance, idempotencyKey: string) {
	return db
		.select({
			amount: schema.creditTransactions.amount,
			balanceAfter: schema.creditTransactions.balanceAfter,
		})
		.from(schema.creditTransactions)
		.where(eq(schema.creditTransactions.idempotencyKey, idempotencyKey))
		.get();
}

/**
 * `INSERT INTO credit_transactions … SELECT … FROM subscriptions WHERE user_id = ?`
 * so the ledger row reads the balance inside the same batch statement. Inserts
 * nothing when the user has no subscription row (or `extraWhere` fails).
 */
function insertLedgerFromBalance(
	db: DBInstance,
	row: {
		id: string;
		userId: string;
		amount: SQL;
		type: schema.NewCreditTransaction["type"];
		description: string;
		stripePaymentIntentId: string | null;
		idempotencyKey: string | null;
		balanceAfter: SQL;
	},
	extraWhere?: SQL,
) {
	return db
		.insert(schema.creditTransactions)
		.select(
			db
				.select({
					id: sql`${row.id}`.as("id"),
					userId: schema.subscriptions.userId,
					amount: row.amount.as("amount"),
					type: sql`${row.type}`.as("type"),
					description: sql`${row.description}`.as("description"),
					stripePaymentIntentId: sql`${row.stripePaymentIntentId}`.as(
						"stripe_payment_intent_id",
					),
					idempotencyKey: sql`${row.idempotencyKey}`.as("idempotency_key"),
					balanceAfter: row.balanceAfter.as("balance_after"),
					createdAt: sql`${nowSeconds()}`.as("created_at"),
				})
				.from(schema.subscriptions)
				.where(and(eq(schema.subscriptions.userId, row.userId), extraWhere)),
		)
		.returning({
			amount: schema.creditTransactions.amount,
			balanceAfter: schema.creditTransactions.balanceAfter,
		});
}

export async function addCredits(
	db: DBInstance,
	userId: string,
	amount: number,
	type: schema.NewCreditTransaction["type"],
	description: string,
	stripePaymentIntentId?: string,
	idempotencyKey?: string,
): Promise<{ applied: boolean; balanceAfter: number }> {
	if (idempotencyKey) {
		const existing = await findByIdempotencyKey(db, idempotencyKey);
		if (existing)
			return { applied: false, balanceAfter: existing.balanceAfter };
	}

	const now = new Date();
	const txId = nanoid();

	try {
		const [, inserted] = await db.batch([
			db
				.insert(schema.subscriptions)
				.values({
					id: nanoid(),
					userId,
					stripeCustomerId: "",
					creditBalance: amount,
					createdAt: now,
					updatedAt: now,
				})
				.onConflictDoUpdate({
					target: schema.subscriptions.userId,
					set: {
						creditBalance: sql`credit_balance + ${amount}`,
						updatedAt: now,
					},
				}),
			insertLedgerFromBalance(db, {
				id: txId,
				userId,
				amount: sql`${amount}`,
				type,
				description,
				stripePaymentIntentId: stripePaymentIntentId ?? null,
				idempotencyKey: idempotencyKey ?? null,
				balanceAfter: sql`${schema.subscriptions.creditBalance}`,
			}),
		]);
		return {
			applied: true,
			balanceAfter: inserted[0]?.balanceAfter ?? amount,
		};
	} catch (error) {
		// A concurrent grant with the same key won the race; the batch rolled back.
		if (idempotencyKey && isIdempotencyConflict(error)) {
			const existing = await findByIdempotencyKey(db, idempotencyKey);
			if (existing) {
				return { applied: false, balanceAfter: existing.balanceAfter };
			}
		}
		throw error;
	}
}

/**
 * Claw back refunded credit-pack credits without ever letting `credit_balance`
 * go negative. Idempotent when `idempotencyKey` is supplied.
 */
export async function clawbackCredits(
	db: DBInstance,
	userId: string,
	amount: number,
	description: string,
	opts: {
		stripePaymentIntentId?: string | null;
		idempotencyKey?: string;
	} = {},
): Promise<{ applied: boolean; removed: number; balanceAfter: number }> {
	if (opts.idempotencyKey) {
		const existing = await findByIdempotencyKey(db, opts.idempotencyKey);
		if (existing) {
			return {
				applied: false,
				removed: Math.abs(existing.amount),
				balanceAfter: existing.balanceAfter,
			};
		}
	}

	const requested = Math.max(0, amount);
	try {
		// The ledger row is computed from the pre-update balance, then the update
		// applies the same clamped amount; both run atomically in one batch.
		const [inserted] = await db.batch([
			insertLedgerFromBalance(db, {
				id: nanoid(),
				userId,
				amount: sql`-MIN(${schema.subscriptions.creditBalance}, ${requested})`,
				type: "refund",
				description,
				stripePaymentIntentId: opts.stripePaymentIntentId ?? null,
				idempotencyKey: opts.idempotencyKey ?? null,
				balanceAfter: sql`MAX(0, ${schema.subscriptions.creditBalance} - ${requested})`,
			}),
			db
				.update(schema.subscriptions)
				.set({
					creditBalance: sql`MAX(0, credit_balance - ${requested})`,
					updatedAt: new Date(),
				})
				.where(eq(schema.subscriptions.userId, userId)),
		]);
		const row = inserted[0];
		if (!row) return { applied: false, removed: 0, balanceAfter: 0 };
		return {
			applied: true,
			removed: Math.abs(row.amount),
			balanceAfter: row.balanceAfter,
		};
	} catch (error) {
		if (opts.idempotencyKey && isIdempotencyConflict(error)) {
			const existing = await findByIdempotencyKey(db, opts.idempotencyKey);
			if (existing) {
				return {
					applied: false,
					removed: Math.abs(existing.amount),
					balanceAfter: existing.balanceAfter,
				};
			}
		}
		throw error;
	}
}

export async function deductCredits(
	db: DBInstance,
	userId: string,
	amount: number,
	description: string,
	notify?: { env: AppEnv; config: AppConfig },
): Promise<{ success: boolean; balanceAfter: number }> {
	const balanceBefore = await getBalance(db, userId);

	// The ledger insert and the debit share the same `credit_balance >= amount`
	// guard, and the update is additionally tied to the ledger row existing, so
	// the pair is all-or-nothing inside the batch.
	const txId = nanoid();
	const [inserted] = await db.batch([
		insertLedgerFromBalance(
			db,
			{
				id: txId,
				userId,
				amount: sql`${-amount}`,
				type: "usage",
				description,
				stripePaymentIntentId: null,
				idempotencyKey: null,
				balanceAfter: sql`${schema.subscriptions.creditBalance} - ${amount}`,
			},
			gte(schema.subscriptions.creditBalance, amount),
		),
		db
			.update(schema.subscriptions)
			.set({
				creditBalance: sql`credit_balance - ${amount}`,
				updatedAt: new Date(),
			})
			.where(
				and(
					eq(schema.subscriptions.userId, userId),
					gte(schema.subscriptions.creditBalance, amount),
					sql`EXISTS (SELECT 1 FROM credit_transactions WHERE id = ${txId})`,
				),
			),
	]);
	const applied = inserted.length > 0;
	const newBalance = inserted[0]?.balanceAfter ?? balanceBefore;

	if (!applied) {
		return { success: false, balanceAfter: balanceBefore };
	}

	if (notify) {
		if (
			newBalance <= LOW_CREDIT_NOTIFY_THRESHOLD &&
			newBalance + amount > LOW_CREDIT_NOTIFY_THRESHOLD
		) {
			const [prefs, u, locale] = await Promise.all([
				getNotificationPrefs(db, userId),
				db
					.select({
						email: userSchema.user.email,
						name: userSchema.user.name,
					})
					.from(userSchema.user)
					.where(eq(userSchema.user.id, userId))
					.get(),
				getUserLocale(db, userId),
			]);
			if (prefs.notifyLowBalance && u?.email) {
				try {
					await sendLowBalanceEmail(
						notify.env,
						notify.config,
						{ email: u.email, name: u.name },
						newBalance,
						LOW_CREDIT_NOTIFY_THRESHOLD,
						locale,
					);
				} catch (e) {
					console.error("[credits] low balance email failed", e);
				}
			}
		}
	}

	return { success: true, balanceAfter: newBalance };
}
