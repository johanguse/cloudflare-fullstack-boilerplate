import { Button } from "@client/components/ui/button";
import {
	type TurnstileRef,
	TurnstileWidget,
} from "@client/components/ui/turnstile";
import { RotateCcw } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * Turnstile state for auth forms: the widget to render, the current token,
 * request headers for Better Auth's captcha plugin, and `reset()` to call
 * after each submit (tokens are single-use). Shows a retry button when the
 * widget errors instead of leaving the form stuck.
 */
export function useAuthTurnstile() {
	const { t } = useTranslation();
	const ref = useRef<TurnstileRef>(null);
	const [token, setToken] = useState<string | null>(null);
	const [failed, setFailed] = useState(false);

	const reset = useCallback(() => {
		ref.current?.reset();
		setToken(null);
		setFailed(false);
	}, []);

	const widget = (
		<div className="space-y-2">
			<TurnstileWidget
				ref={ref}
				onVerify={(value) => {
					setToken(value);
					setFailed(false);
				}}
				onExpire={() => setToken(null)}
				onError={() => {
					setToken(null);
					setFailed(true);
				}}
			/>
			{failed && (
				<div
					role="alert"
					className="flex items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
				>
					<span>
						{t("auth.turnstile.failed", "The security check couldn't load.")}
					</span>
					<Button type="button" variant="outline" size="xs" onClick={reset}>
						<RotateCcw aria-hidden="true" />
						{t("auth.turnstile.retry", "Retry")}
					</Button>
				</div>
			)}
		</div>
	);

	const headers = useMemo(
		() => (token ? { "x-captcha-response": token } : undefined),
		[token],
	);

	return { token, ready: token !== null, reset, widget, headers };
}
