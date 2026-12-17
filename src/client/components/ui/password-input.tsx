import { Button } from "@client/components/ui/button";
import { Input } from "@client/components/ui/input";
import { cn } from "@client/lib/utils";
import { Eye, EyeOff } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type PasswordInputProps = Omit<React.ComponentProps<"input">, "type">;

/** Password field with an accessible show/hide toggle. */
export function PasswordInput({
	className,
	disabled,
	...props
}: PasswordInputProps) {
	const { t } = useTranslation();
	const [visible, setVisible] = useState(false);
	const label = visible
		? t("auth.hidePassword", "Hide password")
		: t("auth.showPassword", "Show password");

	return (
		<div className="relative">
			<Input
				type={visible ? "text" : "password"}
				className={cn("pe-10", className)}
				disabled={disabled}
				{...props}
			/>
			<Button
				type="button"
				variant="ghost"
				size="icon-sm"
				disabled={disabled}
				aria-label={label}
				aria-pressed={visible}
				title={label}
				className="absolute end-0.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
				onClick={() => setVisible((v) => !v)}
			>
				{visible ? (
					<EyeOff className="size-4" aria-hidden="true" />
				) : (
					<Eye className="size-4" aria-hidden="true" />
				)}
			</Button>
		</div>
	);
}
