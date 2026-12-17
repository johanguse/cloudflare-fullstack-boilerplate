import { toast } from "sonner";

/**
 * Copy text and confirm with a toast. Returns whether the copy succeeded
 * (the Clipboard API rejects without a user gesture or on insecure origins).
 */
export async function copyText(
	text: string,
	messages: { success: string; error: string },
): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		toast.success(messages.success);
		return true;
	} catch {
		toast.error(messages.error);
		return false;
	}
}
