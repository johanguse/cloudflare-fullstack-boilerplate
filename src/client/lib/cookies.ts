const DEFAULT_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

/** Read a (non-HttpOnly) cookie value by name. */
export function getCookie(name: string): string | undefined {
	if (typeof document === "undefined") return undefined;
	for (const part of document.cookie.split(";")) {
		const [key, ...rest] = part.trim().split("=");
		if (key === name) return decodeURIComponent(rest.join("="));
	}
	return undefined;
}

export function hasCookie(name: string): boolean {
	return getCookie(name) !== undefined;
}

export function setCookie(
	name: string,
	value: string,
	maxAge: number = DEFAULT_MAX_AGE,
): void {
	if (typeof document === "undefined") return;
	// biome-ignore lint/suspicious/noDocumentCookie: tiny helper, no cookie library
	document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; samesite=lax`;
}

export function removeCookie(name: string): void {
	if (typeof document === "undefined") return;
	// biome-ignore lint/suspicious/noDocumentCookie: tiny helper, no cookie library
	document.cookie = `${name}=; path=/; max-age=0`;
}
