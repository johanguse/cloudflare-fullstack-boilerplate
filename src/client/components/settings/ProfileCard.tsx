import { SettingsCard } from "@client/components/settings/SettingsCard";
import { Button } from "@client/components/ui/button";
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@client/components/ui/form";
import { Input } from "@client/components/ui/input";
import { Skeleton } from "@client/components/ui/skeleton";
import { authClient } from "@client/lib/auth-client";
import { trpc } from "@client/lib/trpc-client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";

const profileSchema = z.object({
	name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
});
type ProfileForm = z.infer<typeof profileSchema>;

export function ProfileCard() {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const { refetch: refetchSession } = authClient.useSession();
	const profileQuery = trpc.user.getProfile.useQuery();
	const updateMutation = trpc.user.updateProfile.useMutation({
		onSuccess: () => {
			toast.success(t("profile.updated", "Profile updated"));
			utils.user.getProfile.invalidate();
			// Better Auth holds the session (and the name shown in the dashboard
			// greeting) separately from tRPC — refetch it so the change is live.
			refetchSession();
		},
		onError: (err) => toast.error(err.message),
	});

	const form = useForm<ProfileForm>({
		resolver: zodResolver(profileSchema),
		defaultValues: { name: "" },
	});

	useEffect(() => {
		if (profileQuery.data?.name) form.reset({ name: profileQuery.data.name });
	}, [profileQuery.data, form]);

	return (
		<SettingsCard
			title={t("settings.profile.title", "Profile")}
			description={t(
				"settings.profile.desc",
				"Update your personal details used across your workspace.",
			)}
		>
			{profileQuery.isPending ? (
				<div className="space-y-4">
					<Skeleton className="h-9 w-full" />
					<Skeleton className="h-9 w-28" />
				</div>
			) : (
				<Form {...form}>
					<form
						onSubmit={form.handleSubmit((d) =>
							updateMutation.mutate({ name: d.name }),
						)}
						className="space-y-4"
					>
						<FormField
							control={form.control}
							name="name"
							render={({ field }) => (
								<FormItem>
									<FormLabel>{t("profile.fullName", "Name")}</FormLabel>
									<FormControl
										render={
											<Input
												placeholder={t("profile.namePlaceholder", "Your name")}
												autoComplete="name"
												{...field}
											/>
										}
									/>
									<FormMessage />
								</FormItem>
							)}
						/>
						<Button
							type="submit"
							disabled={updateMutation.isPending || !form.formState.isDirty}
						>
							{updateMutation.isPending && (
								<Loader2 className="size-4 animate-spin" />
							)}
							{t("profile.save", "Save profile")}
						</Button>
					</form>
				</Form>
			)}
		</SettingsCard>
	);
}
