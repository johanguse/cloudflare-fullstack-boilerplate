import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";

/**
 * Thin top progress bar shown while a route transition is pending (loaders,
 * lazy route chunks). Delayed so instant navigations don't flash it.
 */
export function NavigationProgress() {
	const isPending = useRouterState({ select: (s) => s.status === "pending" });
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		if (!isPending) {
			setVisible(false);
			return;
		}
		const timer = window.setTimeout(() => setVisible(true), 150);
		return () => window.clearTimeout(timer);
	}, [isPending]);

	if (!visible) return null;
	return (
		<div
			role="progressbar"
			aria-label="Loading page"
			className="fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden bg-primary/20"
		>
			<div className="h-full w-1/3 animate-[nav-progress_1s_ease-in-out_infinite] bg-primary motion-reduce:animate-none" />
		</div>
	);
}
