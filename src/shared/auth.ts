/** Password policy shared by Better Auth (server) and every client form. */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

/** Social providers the app knows how to render; each is enabled by env. */
export const SOCIAL_PROVIDER_IDS = ["google", "github"] as const;
export type SocialProviderId = (typeof SOCIAL_PROVIDER_IDS)[number];
