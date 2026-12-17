import { eq } from "drizzle-orm";
import type { DBInstance } from "../db";
import * as schema from "../db/schema/auth";

export async function getUserLocale(
	db: DBInstance,
	userId: string,
): Promise<string> {
	const row = await db
		.select({ locale: schema.user.locale })
		.from(schema.user)
		.where(eq(schema.user.id, userId))
		.get();
	return row?.locale ?? "en";
}

/** Locale for an email address that may not belong to an account yet. */
export async function getUserLocaleByEmail(
	db: DBInstance,
	email: string,
): Promise<string | undefined> {
	const row = await db
		.select({ locale: schema.user.locale })
		.from(schema.user)
		.where(eq(schema.user.email, email.trim().toLowerCase()))
		.get();
	return row?.locale;
}
