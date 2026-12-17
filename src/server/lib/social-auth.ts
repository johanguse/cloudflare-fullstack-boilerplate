import { SOCIAL_PROVIDER_IDS, type SocialProviderId } from "../../shared/auth";
import type { AppEnv } from "./types";

type ProviderCredentials = { clientId: string; clientSecret: string };

function credentialsFor(
	env: Partial<AppEnv>,
	provider: SocialProviderId,
): ProviderCredentials | null {
	const [clientId, clientSecret] =
		provider === "google"
			? [env.BETTER_AUTH_GOOGLE_CLIENT_ID, env.BETTER_AUTH_GOOGLE_CLIENT_SECRET]
			: [
					env.BETTER_AUTH_GITHUB_CLIENT_ID,
					env.BETTER_AUTH_GITHUB_CLIENT_SECRET,
				];
	const id = clientId?.trim();
	const secret = clientSecret?.trim();
	// A provider with a missing half would render a button that always fails.
	return id && secret ? { clientId: id, clientSecret: secret } : null;
}

/** Providers with both a client id and secret configured, in display order. */
export function getConfiguredSocialProviders(
	env: Partial<AppEnv>,
): SocialProviderId[] {
	return SOCIAL_PROVIDER_IDS.filter((id) => credentialsFor(env, id) !== null);
}

/** Better Auth `socialProviders` config containing only configured providers. */
export function buildSocialProviders(
	env: Partial<AppEnv>,
): Partial<Record<SocialProviderId, ProviderCredentials>> {
	const providers: Partial<Record<SocialProviderId, ProviderCredentials>> = {};
	for (const id of SOCIAL_PROVIDER_IDS) {
		const credentials = credentialsFor(env, id);
		if (credentials) providers[id] = credentials;
	}
	return providers;
}
