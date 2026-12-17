import { useCallback, useEffect, useState } from "react";

/** Countdown for "resend in Ns" buttons. */
export function useCooldown() {
	const [secondsLeft, setSecondsLeft] = useState(0);

	useEffect(() => {
		if (secondsLeft <= 0) return;
		const timer = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
		return () => window.clearTimeout(timer);
	}, [secondsLeft]);

	const start = useCallback((seconds: number) => setSecondsLeft(seconds), []);

	return { secondsLeft, active: secondsLeft > 0, start };
}
