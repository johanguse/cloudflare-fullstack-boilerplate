import { safeRedirectPath } from "@client/lib/auth-redirect";
import { describe, expect, it } from "vitest";

describe("safeRedirectPath", () => {
	it("keeps in-app paths with query and hash", () => {
		expect(safeRedirectPath("/dashboard/billing/upgrade?plan=pro#top")).toBe(
			"/dashboard/billing/upgrade?plan=pro#top",
		);
	});

	it.each([
		"https://evil.com",
		"//evil.com",
		"/\\evil.com",
		"\\\\evil.com",
		"javascript:alert(1)",
		"dashboard",
		"/dash\nboard",
		"",
	])("rejects %s", (value) => {
		expect(safeRedirectPath(value)).toBe("/dashboard");
	});

	it("rejects non-strings", () => {
		expect(safeRedirectPath(undefined)).toBe("/dashboard");
		expect(safeRedirectPath(42)).toBe("/dashboard");
	});

	it("never redirects back to an auth page", () => {
		expect(safeRedirectPath("/login?redirect=/x")).toBe("/dashboard");
		expect(safeRedirectPath("/register")).toBe("/dashboard");
	});

	it("uses the provided fallback", () => {
		expect(safeRedirectPath("//evil.com", "/home")).toBe("/home");
	});
});
