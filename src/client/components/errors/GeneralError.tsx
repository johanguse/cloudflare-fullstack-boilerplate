import { Button } from "@client/components/ui/button";
import * as Sentry from "@sentry/react";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ErrorView } from "./ErrorView";

export function GeneralError({ error, reset }: Partial<ErrorComponentProps>) {
	const { t } = useTranslation();

	// The router's error boundary catches render/loader errors, so they never
	// reach Sentry's global handlers. Report them explicitly.
	useEffect(() => {
		if (error) {
			Sentry.captureException(error, {
				tags: { boundary: "router-error-component" },
			});
		}
	}, [error]);

	return (
		<ErrorView
			code="500"
			title={t("errors.general.title", "Something went wrong")}
			description={t(
				"errors.general.description",
				"An unexpected error occurred. Please try again.",
			)}
			actions={
				reset ? (
					<Button variant="outline" onClick={reset}>
						{t("errors.tryAgain", "Try again")}
					</Button>
				) : null
			}
		/>
	);
}
