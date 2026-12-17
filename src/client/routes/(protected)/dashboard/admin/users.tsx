import { Avatar, AvatarFallback } from "@client/components/ui/avatar";
import { Badge } from "@client/components/ui/badge";
import { Button } from "@client/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@client/components/ui/card";
import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@client/components/ui/dropdown-menu";
import { Input } from "@client/components/ui/input";
import { Label } from "@client/components/ui/label";
import { Pagination } from "@client/components/ui/pagination";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@client/components/ui/select";
import { Separator } from "@client/components/ui/separator";
import { Skeleton } from "@client/components/ui/skeleton";
import { useDebouncedValue } from "@client/hooks/use-debounced-value";
import { authClient } from "@client/lib/auth-client";
import { formatDate } from "@client/lib/formatters";
import { trpc } from "@client/lib/trpc-client";
import type { AppRouter } from "@server/routers/index";
import { createFileRoute } from "@tanstack/react-router";
import type { inferRouterOutputs } from "@trpc/server";
import {
	Ban,
	CheckCircle2,
	MoreHorizontal,
	Search,
	ShieldCheck,
	ShieldOff,
	UserRoundCog,
	XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";

const PAGE_SIZE = 25;

// Filters live in the URL so the view is shareable and survives reloads.
const searchSchema = z.object({
	q: z.string().optional(),
	status: z.enum(["all", "active", "banned"]).optional(),
	sort: z.enum(["newest", "oldest", "name", "email"]).optional(),
	page: z.coerce.number().int().min(0).optional(),
});

export const Route = createFileRoute("/(protected)/dashboard/admin/users")({
	validateSearch: searchSchema,
	component: AdminUsersPage,
});

type AdminUser =
	inferRouterOutputs<AppRouter>["admin"]["listUsers"]["users"][number];

function initialsOf(user: { name: string | null; email: string }) {
	return user.name
		? user.name
				.split(" ")
				.map((n) => n[0])
				.join("")
				.toUpperCase()
				.slice(0, 2)
		: user.email[0].toUpperCase();
}

function AdminUsersPage() {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const navigate = Route.useNavigate();
	const {
		q = "",
		status = "all",
		sort = "newest",
		page = 0,
	} = Route.useSearch();
	const [searchInput, setSearchInput] = useState(q);
	const search = useDebouncedValue(searchInput.trim());
	const { data: session } = authClient.useSession();
	const [banTarget, setBanTarget] = useState<AdminUser | null>(null);
	const [banReason, setBanReason] = useState("");
	const [banDays, setBanDays] = useState("");
	const [busy, setBusy] = useState(false);

	const setSearch = (patch: Partial<z.infer<typeof searchSchema>>) =>
		navigate({
			search: (prev) => ({ ...prev, page: 0, ...patch }),
			replace: true,
		});

	// Sync the debounced search box into the URL.
	useEffect(() => {
		if (search === q) return;
		navigate({
			search: (prev) => ({ ...prev, page: 0, q: search || undefined }),
			replace: true,
		});
	}, [search, q, navigate]);

	const usersQuery = trpc.admin.listUsers.useQuery({
		limit: PAGE_SIZE,
		offset: page * PAGE_SIZE,
		search: q || undefined,
		status,
		sort,
	});
	const total = usersQuery.data?.total ?? 0;
	const users = usersQuery.data?.users ?? [];

	const refresh = () => utils.admin.listUsers.invalidate();
	const updateRole = trpc.admin.updateUserRole.useMutation({
		onSuccess: () => {
			toast.success(t("admin.users.roleUpdated", "Role updated"));
			void refresh();
		},
		onError: (e) => toast.error(e.message),
	});

	const runAdminAction = async (
		action: () => Promise<{ error: { message?: string } | null }>,
		success: string,
	) => {
		setBusy(true);
		const { error } = await action();
		setBusy(false);
		if (error) {
			toast.error(
				error.message ?? t("admin.users.actionFailed", "Action failed"),
			);
			return false;
		}
		toast.success(success);
		void refresh();
		return true;
	};

	const ban = async () => {
		if (!banTarget) return;
		const days = Number(banDays);
		const ok = await runAdminAction(
			() =>
				authClient.admin.banUser({
					userId: banTarget.id,
					banReason: banReason.trim() || undefined,
					banExpiresIn: days > 0 ? days * 86_400 : undefined,
				}),
			t("admin.users.banned", "User suspended and signed out"),
		);
		if (ok) {
			setBanTarget(null);
			setBanReason("");
			setBanDays("");
		}
	};

	const impersonate = async (user: AdminUser) => {
		setBusy(true);
		const { error } = await authClient.admin.impersonateUser({
			userId: user.id,
		});
		setBusy(false);
		if (error) {
			toast.error(
				error.message ?? t("admin.users.actionFailed", "Action failed"),
			);
			return;
		}
		// Full reload so every cached query belongs to the impersonated user.
		window.location.assign("/dashboard");
	};

	return (
		<div className="w-full space-y-6">
			<div>
				<h1 className="text-2xl font-semibold tracking-tight">
					{t("admin.users.title", "All Users")}
				</h1>
				<p className="text-sm text-muted-foreground">
					{t("admin.users.subtitle", "View and manage all registered users.")}
				</p>
			</div>
			<Separator />

			<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
				<div className="relative flex-1">
					<Search
						className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
						aria-hidden="true"
					/>
					<Input
						type="search"
						value={searchInput}
						onChange={(e) => setSearchInput(e.target.value)}
						placeholder={t("admin.users.search", "Search by name or email")}
						aria-label={t("admin.users.search", "Search by name or email")}
						className="pl-9"
					/>
				</div>
				<Select
					items={[
						{ value: "all", label: t("admin.users.filter.all", "All users") },
						{
							value: "active",
							label: t("admin.users.filter.active", "Active"),
						},
						{
							value: "banned",
							label: t("admin.users.filter.banned", "Suspended"),
						},
					]}
					value={status}
					onValueChange={(v) =>
						setSearch({ status: (v ?? "all") as typeof status })
					}
				>
					<SelectTrigger
						className="w-40"
						aria-label={t("admin.users.filter.label", "Status")}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							{t("admin.users.filter.all", "All users")}
						</SelectItem>
						<SelectItem value="active">
							{t("admin.users.filter.active", "Active")}
						</SelectItem>
						<SelectItem value="banned">
							{t("admin.users.filter.banned", "Suspended")}
						</SelectItem>
					</SelectContent>
				</Select>
				<Select
					items={[
						{
							value: "newest",
							label: t("admin.users.sort.newest", "Newest first"),
						},
						{
							value: "oldest",
							label: t("admin.users.sort.oldest", "Oldest first"),
						},
						{ value: "name", label: t("admin.users.sort.name", "Name") },
						{ value: "email", label: t("admin.users.sort.email", "Email") },
					]}
					value={sort}
					onValueChange={(v) =>
						setSearch({ sort: (v ?? "newest") as typeof sort })
					}
				>
					<SelectTrigger
						className="w-40"
						aria-label={t("admin.users.sort.label", "Sort")}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="newest">
							{t("admin.users.sort.newest", "Newest first")}
						</SelectItem>
						<SelectItem value="oldest">
							{t("admin.users.sort.oldest", "Oldest first")}
						</SelectItem>
						<SelectItem value="name">
							{t("admin.users.sort.name", "Name")}
						</SelectItem>
						<SelectItem value="email">
							{t("admin.users.sort.email", "Email")}
						</SelectItem>
					</SelectContent>
				</Select>
			</div>

			<Card>
				<CardHeader>
					<CardTitle className="text-base">
						{t("admin.users.list", "User list")}
					</CardTitle>
					<CardDescription>
						{usersQuery.isPending
							? "…"
							: t("admin.users.count", "{{count}} users total", {
									count: total,
								})}
					</CardDescription>
				</CardHeader>
				<CardContent className="p-0">
					{usersQuery.isPending ? (
						<div className="divide-y">
							{Array.from({ length: 5 }).map((_, i) => (
								<div key={i} className="flex items-center gap-3 px-6 py-4">
									<Skeleton className="size-9 rounded-full" />
									<div className="flex-1 space-y-1">
										<Skeleton className="h-4 w-32" />
										<Skeleton className="h-3 w-48" />
									</div>
								</div>
							))}
						</div>
					) : users.length === 0 ? (
						<p className="px-6 py-10 text-center text-sm text-muted-foreground">
							{t("admin.users.empty", "No users match these filters.")}
						</p>
					) : (
						<ul className="divide-y">
							{users.map((user) => {
								const isSelf = user.id === session?.user.id;
								return (
									<li
										key={user.id}
										className="flex items-center gap-3 px-6 py-3"
									>
										<Avatar>
											<AvatarFallback className="text-xs">
												{initialsOf(user)}
											</AvatarFallback>
										</Avatar>
										<div className="min-w-0 flex-1">
											<p className="flex items-center gap-1.5 truncate text-sm font-medium">
												{user.name || "—"}
												{user.emailVerified ? (
													<CheckCircle2
														className="size-3.5 text-emerald-500"
														aria-label={t(
															"admin.users.verified",
															"Email verified",
														)}
													/>
												) : (
													<XCircle
														className="size-3.5 text-muted-foreground"
														aria-label={t(
															"admin.users.unverified",
															"Email not verified",
														)}
													/>
												)}
											</p>
											<p className="truncate text-xs text-muted-foreground">
												{user.email} · {formatDate(user.createdAt)}
											</p>
										</div>
										<div className="flex shrink-0 items-center gap-2">
											{user.banned && (
												<Badge
													variant="destructive"
													title={user.banReason ?? undefined}
												>
													{t("admin.users.suspended", "Suspended")}
												</Badge>
											)}
											{user.role === "admin" && (
												<Badge variant="outline">
													{t("admin.users.admin", "Admin")}
												</Badge>
											)}
											<Badge
												variant={user.plan === "free" ? "secondary" : "default"}
												className="capitalize"
											>
												{user.plan}
											</Badge>
											<DropdownMenu>
												<DropdownMenuTrigger
													render={
														<Button
															variant="ghost"
															size="icon-sm"
															aria-label={t("admin.users.actions", {
																defaultValue: "Actions for {{email}}",
																email: user.email,
															})}
															disabled={busy}
														/>
													}
												>
													<MoreHorizontal className="size-4" />
												</DropdownMenuTrigger>
												<DropdownMenuContent align="end">
													<DropdownMenuItem
														disabled={updateRole.isPending || isSelf}
														onClick={() =>
															updateRole.mutate({
																userId: user.id,
																role: user.role === "admin" ? "user" : "admin",
															})
														}
													>
														{user.role === "admin" ? (
															<ShieldOff />
														) : (
															<ShieldCheck />
														)}
														{user.role === "admin"
															? t("admin.users.removeAdmin", "Remove admin")
															: t("admin.users.makeAdmin", "Make admin")}
													</DropdownMenuItem>
													<DropdownMenuItem
														disabled={isSelf || user.banned}
														onClick={() => void impersonate(user)}
													>
														<UserRoundCog />
														{t("admin.users.impersonate", "Sign in as user")}
													</DropdownMenuItem>
													<DropdownMenuSeparator />
													{user.banned ? (
														<DropdownMenuItem
															onClick={() =>
																void runAdminAction(
																	() =>
																		authClient.admin.unbanUser({
																			userId: user.id,
																		}),
																	t("admin.users.unbanned", "User reactivated"),
																)
															}
														>
															<CheckCircle2 />
															{t("admin.users.unban", "Reactivate")}
														</DropdownMenuItem>
													) : (
														<DropdownMenuItem
															disabled={isSelf}
															className="text-destructive focus:text-destructive"
															onClick={() => setBanTarget(user)}
														>
															<Ban />
															{t("admin.users.ban", "Suspend")}
														</DropdownMenuItem>
													)}
												</DropdownMenuContent>
											</DropdownMenu>
										</div>
									</li>
								);
							})}
						</ul>
					)}
				</CardContent>
			</Card>

			{total > PAGE_SIZE && (
				<Pagination
					page={page}
					pageCount={Math.ceil(total / PAGE_SIZE)}
					onPageChange={(next) =>
						navigate({ search: (prev) => ({ ...prev, page: next }) })
					}
				/>
			)}

			<ConfirmDialog
				open={banTarget !== null}
				onOpenChange={(open) => !open && setBanTarget(null)}
				destructive
				isLoading={busy}
				title={t("admin.users.banTitle", {
					defaultValue: "Suspend {{email}}?",
					email: banTarget?.email ?? "",
				})}
				description={t(
					"admin.users.banDesc",
					"They'll be signed out everywhere and can't sign in until reactivated.",
				)}
				confirmText={t("admin.users.ban", "Suspend")}
				onConfirm={() => void ban()}
			>
				<div className="space-y-3">
					<div className="space-y-1.5">
						<Label htmlFor="ban-reason">
							{t(
								"admin.users.banReason",
								"Reason (optional, shown to the user)",
							)}
						</Label>
						<Input
							id="ban-reason"
							value={banReason}
							onChange={(e) => setBanReason(e.target.value)}
							maxLength={200}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="ban-days">
							{t(
								"admin.users.banDays",
								"Duration in days (empty = until reactivated)",
							)}
						</Label>
						<Input
							id="ban-days"
							type="number"
							min={1}
							value={banDays}
							onChange={(e) => setBanDays(e.target.value)}
						/>
					</div>
				</div>
			</ConfirmDialog>
		</div>
	);
}
