import { Card } from "@client/components/ui/card";
import { cn } from "@client/lib/utils";
import type * as React from "react";

/** Shared card surface so every auth screen has the same elevation/rhythm. */
export function AuthCard({
	className,
	...props
}: React.ComponentProps<typeof Card>) {
	return (
		<Card
			className={cn("gap-5 border-border/80 shadow-sm", className)}
			{...props}
		/>
	);
}

type StatusTone = "primary" | "success" | "destructive" | "muted";

const TONE_CLASSES: Record<StatusTone, string> = {
	primary: "bg-primary/10 text-primary ring-1 ring-primary/15",
	success:
		"bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/20 dark:text-emerald-400",
	destructive: "bg-destructive/10 text-destructive ring-1 ring-destructive/20",
	muted: "bg-muted text-muted-foreground ring-1 ring-border",
};

/** Circular icon frame for transactional auth states (sent, verified, error). */
export function AuthStatusBadge({
	tone = "primary",
	children,
	className,
}: {
	tone?: StatusTone;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"mx-auto mb-3 flex size-12 items-center justify-center rounded-full [&_svg]:size-6",
				TONE_CLASSES[tone],
				className,
			)}
		>
			{children}
		</div>
	);
}
