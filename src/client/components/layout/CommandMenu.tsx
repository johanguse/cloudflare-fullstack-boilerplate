import { useTheme } from "@client/components/layout/ThemeProvider";
import { THEME_OPTIONS } from "@client/components/layout/ThemeSwitch";
import {
	Command,
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator,
} from "@client/components/ui/command";
import { trpc } from "@client/lib/trpc-client";
import { useNavigate } from "@tanstack/react-router";
import { CreditCard, Sparkles } from "lucide-react";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useNavGroups } from "./nav-items";

const CommandMenuContext = createContext<{ open: () => void }>({
	open: () => {},
});

export function useCommandMenu() {
	return useContext(CommandMenuContext);
}

/** ⌘K / Ctrl+K command palette for navigation and quick actions. */
export function CommandMenuProvider({
	children,
}: {
	children: React.ReactNode;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { setTheme } = useTheme();
	const groups = useNavGroups();
	const { data: roleData } = trpc.user.getRole.useQuery();
	const isAdmin = roleData?.role === "admin";
	const [isOpen, setIsOpen] = useState(false);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				setIsOpen((open) => !open);
			}
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, []);

	const run = useCallback((action: () => void) => {
		setIsOpen(false);
		action();
	}, []);

	const context = useMemo(() => ({ open: () => setIsOpen(true) }), []);

	return (
		<CommandMenuContext.Provider value={context}>
			{children}
			<CommandDialog
				open={isOpen}
				onOpenChange={setIsOpen}
				title={t("commandMenu.title", "Command menu")}
				description={t("commandMenu.description", "Search pages and actions")}
			>
				<Command>
					<CommandInput
						placeholder={t(
							"commandMenu.placeholder",
							"Type a command or search…",
						)}
					/>
					<CommandList>
						<CommandEmpty>
							{t("commandMenu.empty", "No results found.")}
						</CommandEmpty>
						{groups
							.filter((group) => !group.adminOnly || isAdmin)
							.map((group) => (
								<CommandGroup key={group.id} heading={group.label}>
									{group.items.map((item) => (
										<CommandItem
											key={item.to}
											value={`${group.label} ${item.label}`}
											onSelect={() => run(() => navigate({ to: item.to }))}
										>
											<item.Icon />
											{item.label}
										</CommandItem>
									))}
								</CommandGroup>
							))}
						<CommandSeparator />
						<CommandGroup heading={t("commandMenu.actions", "Actions")}>
							<CommandItem
								value={t("billing.upgradePlan", "Upgrade plan")}
								onSelect={() =>
									run(() => navigate({ to: "/dashboard/billing/upgrade" }))
								}
							>
								<Sparkles />
								{t("billing.upgradePlan", "Upgrade plan")}
							</CommandItem>
							<CommandItem
								value={t("billing.history", "Billing history")}
								onSelect={() =>
									run(() => navigate({ to: "/dashboard/billing/history" }))
								}
							>
								<CreditCard />
								{t("billing.history", "Billing history")}
							</CommandItem>
						</CommandGroup>
						<CommandSeparator />
						<CommandGroup heading={t("commandMenu.theme", "Theme")}>
							{THEME_OPTIONS.map(({ value, label, Icon }) => (
								<CommandItem
									key={value}
									value={`theme ${label}`}
									onSelect={() => run(() => setTheme(value))}
								>
									<Icon />
									{t(`userMenu.theme.${value}`, label)}
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</CommandDialog>
		</CommandMenuContext.Provider>
	);
}
