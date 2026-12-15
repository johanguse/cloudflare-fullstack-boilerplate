import { describe, expect, it, vi } from "vitest";
import { createAppConfig } from "../../src/server/lib/config";
import type { AppEnv } from "../../src/server/lib/types";
import { sendEmail, sendWelcomeEmail } from "../../src/server/services/email";

function makeEnv(overrides: Partial<AppEnv> = {}): AppEnv {
	return {
		ENVIRONMENT: "production",
		...overrides,
	} as unknown as AppEnv;
}

describe("email service", () => {
	it("defaults fromEmail to no-reply@notification.cfstack.fans", () => {
		const config = createAppConfig(makeEnv());
		expect(config.fromEmail).toBe("no-reply@notification.cfstack.fans");
	});

	it("sends with sender and recipient names and returns messageId", async () => {
		const send = vi.fn().mockResolvedValue({ messageId: "msg_123" });
		const env = makeEnv({
			APP_NAME: "CF Full Stack",
			FROM_EMAIL: "no-reply@notification.cfstack.fans",
			EMAIL: { send } as unknown as SendEmail,
		});
		const config = createAppConfig(env);

		const result = await sendEmail(env, config, {
			to: { email: "jane@example.com", name: "Jane Doe" },
			subject: "Welcome!",
			html: "<h1>Thanks for joining!</h1>",
		});

		expect(result).toEqual({ ok: true, messageId: "msg_123" });
		expect(send).toHaveBeenCalledWith({
			from: {
				email: "no-reply@notification.cfstack.fans",
				name: "CF Full Stack",
			},
			to: { email: "jane@example.com", name: "Jane Doe" },
			subject: "Welcome!",
			html: "<h1>Thanks for joining!</h1>",
			text: "Thanks for joining!",
		});
	});

	it("passes recipient name in sendWelcomeEmail and falls back cleanly when blank", async () => {
		const send = vi.fn().mockResolvedValue({ messageId: "msg_456" });
		const env = makeEnv({
			APP_NAME: "CF Full Stack",
			FROM_EMAIL: "no-reply@notification.cfstack.fans",
			EMAIL: { send } as unknown as SendEmail,
		});
		const config = createAppConfig(env);

		await sendWelcomeEmail(env, config, "jane@example.com", "Jane Doe", "en");
		expect(send).toHaveBeenLastCalledWith(
			expect.objectContaining({
				from: {
					email: "no-reply@notification.cfstack.fans",
					name: "CF Full Stack",
				},
				to: { email: "jane@example.com", name: "Jane Doe" },
			}),
		);

		await sendWelcomeEmail(env, config, "anon@example.com", "   ", "en");
		expect(send).toHaveBeenLastCalledWith(
			expect.objectContaining({
				to: "anon@example.com",
			}),
		);
	});

	it("skips sending in development", async () => {
		const send = vi.fn();
		const env = makeEnv({
			ENVIRONMENT: "development",
			EMAIL: { send } as unknown as SendEmail,
		});
		const config = createAppConfig(env);

		const result = await sendEmail(env, config, {
			to: { email: "jane@example.com", name: "Jane Doe" },
			subject: "Dev test",
			html: "<p>Hello</p>",
		});

		expect(result).toEqual({ ok: true, skipped: true });
		expect(send).not.toHaveBeenCalled();
	});

	it("returns skipped error when EMAIL binding is missing", async () => {
		const env = makeEnv({ EMAIL: undefined });
		const config = createAppConfig(env);

		const result = await sendEmail(env, config, {
			to: "recipient@example.com",
			subject: "No binding",
			html: "<p>Hello</p>",
		});

		expect(result).toEqual({ ok: false, skipped: true });
	});
});
