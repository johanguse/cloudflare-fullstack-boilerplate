import {
	buildSocialProviders,
	getConfiguredSocialProviders,
} from "@server/lib/social-auth";
import type { AppEnv } from "@server/lib/types";
import { restApiRouter } from "@server/routers/rest";
import { describe, expect, it } from "vitest";

const env = (vars: Partial<AppEnv>) => vars as AppEnv;

describe("social provider discovery", () => {
	it("only lists providers with both client id and secret", () => {
		const vars = env({
			BETTER_AUTH_GOOGLE_CLIENT_ID: "google-id",
			BETTER_AUTH_GOOGLE_CLIENT_SECRET: "google-secret",
			BETTER_AUTH_GITHUB_CLIENT_ID: "github-id",
			BETTER_AUTH_GITHUB_CLIENT_SECRET: "  ",
		});
		expect(getConfiguredSocialProviders(vars)).toEqual(["google"]);
		expect(buildSocialProviders(vars)).toEqual({
			google: { clientId: "google-id", clientSecret: "google-secret" },
		});
	});

	it("returns no providers when nothing is configured", () => {
		expect(getConfiguredSocialProviders(env({}))).toEqual([]);
		expect(buildSocialProviders(env({}))).toEqual({});
	});

	it("serves the configured providers publicly", async () => {
		const response = await restApiRouter.request(
			"/auth/providers",
			{},
			env({
				BETTER_AUTH_GITHUB_CLIENT_ID: "github-id",
				BETTER_AUTH_GITHUB_CLIENT_SECRET: "github-secret",
			}),
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ providers: ["github"] });
	});
});
