import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@client/components/ui/alert-dialog";
import { Button } from "@client/components/ui/button";
import { Loader2 } from "lucide-react";
import type * as React from "react";
import { useTranslation } from "react-i18next";

interface ConfirmDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: React.ReactNode;
	description: React.ReactNode;
	confirmText?: React.ReactNode;
	cancelText?: React.ReactNode;
	destructive?: boolean;
	isLoading?: boolean;
	disabled?: boolean;
	onConfirm: () => void;
	className?: string;
	/** Extra content between the description and the actions (e.g. an input). */
	children?: React.ReactNode;
}

export function ConfirmDialog({
	open,
	onOpenChange,
	title,
	description,
	confirmText,
	cancelText,
	destructive = false,
	isLoading = false,
	disabled = false,
	onConfirm,
	className,
	children,
}: ConfirmDialogProps) {
	const { t } = useTranslation();
	return (
		<AlertDialog
			open={open}
			onOpenChange={(next) => {
				// Keep the dialog open while the confirmed action is in flight.
				if (!next && isLoading) return;
				onOpenChange(next);
			}}
		>
			<AlertDialogContent className={className}>
				<AlertDialogHeader className="text-start">
					<AlertDialogTitle>{title}</AlertDialogTitle>
					<AlertDialogDescription render={<div />}>
						{description}
					</AlertDialogDescription>
				</AlertDialogHeader>
				{children}
				<AlertDialogFooter>
					<AlertDialogCancel disabled={isLoading}>
						{cancelText ?? t("common.cancel", "Cancel")}
					</AlertDialogCancel>
					<Button
						variant={destructive ? "destructive" : "default"}
						onClick={onConfirm}
						disabled={disabled || isLoading}
						aria-busy={isLoading}
					>
						{isLoading && <Loader2 className="size-4 animate-spin" />}
						{confirmText ?? t("common.continue", "Continue")}
					</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
