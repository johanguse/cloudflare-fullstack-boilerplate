import { Button } from "@client/components/ui/button";
import { cn } from "@client/lib/utils";
import { useRouter } from "@tanstack/react-router";
import type * as React from "react";
import { useTranslation } from "react-i18next";

export function ErrorView({
	code,
	title,
	description,
	actions,
	className,
}: {
	code: string;
	title: React.ReactNode;
	description: React.ReactNode;
	actions?: React.ReactNode;
	className?: string;
}) {
	const { t } = useTranslation();
	const router = useRouter();
	return (
		<main
			className={cn(
				"flex min-h-svh w-full flex-col items-center justify-center gap-2 p-6 text-center",
				className,
			)}
		>
			<p className="text-7xl leading-tight font-bold tabular-nums">{code}</p>
			<h1 className="text-lg font-medium">{title}</h1>
			<p className="max-w-sm text-muted-foreground">{description}</p>
			<div className="mt-6 flex gap-3">
				{actions}
				<Button variant="outline" onClick={() => router.history.back()}>
					{t("errors.goBack", "Go back")}
				</Button>
				<Button onClick={() => router.navigate({ to: "/" })}>
					{t("errors.backToHome", "Back to home")}
				</Button>
			</div>
		</main>
	);
}
