/** Small, dependency-free label for a session's user agent ("Chrome on macOS"). */
export function describeUserAgent(userAgent: string | null | undefined): {
	browser: string;
	os: string;
	mobile: boolean;
} {
	const ua = userAgent ?? "";
	const browser = /Edg\//.test(ua)
		? "Edge"
		: /OPR\/|Opera/.test(ua)
			? "Opera"
			: /Firefox\//.test(ua)
				? "Firefox"
				: /Chrome\//.test(ua)
					? "Chrome"
					: /Safari\//.test(ua)
						? "Safari"
						: "Unknown browser";
	const os = /iPhone|iPad|iPod/.test(ua)
		? "iOS"
		: /Android/.test(ua)
			? "Android"
			: /Mac OS X/.test(ua)
				? "macOS"
				: /Windows/.test(ua)
					? "Windows"
					: /Linux/.test(ua)
						? "Linux"
						: "Unknown OS";
	return { browser, os, mobile: /Mobi|iPhone|Android/.test(ua) };
}
