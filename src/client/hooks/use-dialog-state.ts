import { useCallback, useState } from "react";

/**
 * Tracks which of several dialogs is open. Setting the currently open value
 * again closes it.
 * @example const [open, setOpen] = useDialogState<"cancel" | "reactivate">();
 */
export function useDialogState<T extends string | boolean>(
	initialState: T | null = null,
) {
	const [open, setOpenState] = useState<T | null>(initialState);
	const setOpen = useCallback(
		(value: T | null) =>
			setOpenState((prev) => (prev === value ? null : value)),
		[],
	);
	return [open, setOpen] as const;
}
