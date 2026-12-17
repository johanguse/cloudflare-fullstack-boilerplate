import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarSeparator,
} from "@client/components/ui/sidebar";
import { trpc } from "@client/lib/trpc-client";
import { Link, useLocation } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { Fragment } from "react";
import { AppBrand } from "./AppBrand";
import { isNavItemActive, useNavGroups } from "./nav-items";
import { SidebarPlanCard } from "./SidebarPlanCard";
import { UserMenu } from "./UserMenu";

export function AppSidebar() {
	const pathname = useLocation({ select: (l) => l.pathname });
	const groups = useNavGroups();
	const { data: roleData } = trpc.user.getRole.useQuery();
	const isAdmin = roleData?.role === "admin";

	return (
		<Sidebar collapsible="icon">
			<SidebarHeader>
				<AppBrand />
			</SidebarHeader>

			<SidebarContent data-tour="sidebar-nav">
				{groups
					.filter((group) => !group.adminOnly || isAdmin)
					.map((group) => (
						<Fragment key={group.id}>
							{group.adminOnly && <SidebarSeparator />}
							<SidebarGroup>
								<SidebarGroupLabel className="flex items-center gap-1.5">
									{group.adminOnly && <ShieldCheck className="size-3" />}
									{group.label}
								</SidebarGroupLabel>
								<SidebarMenu>
									{group.items.map((item) => (
										<SidebarMenuItem key={item.to}>
											<SidebarMenuButton
												isActive={isNavItemActive(item, pathname)}
												tooltip={item.label}
												render={<Link to={item.to} />}
											>
												<item.Icon />
												<span>{item.label}</span>
											</SidebarMenuButton>
										</SidebarMenuItem>
									))}
								</SidebarMenu>
							</SidebarGroup>
						</Fragment>
					))}
			</SidebarContent>

			<SidebarFooter>
				<SidebarPlanCard />
				<SidebarMenu>
					<SidebarMenuItem>
						<UserMenu />
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarFooter>
		</Sidebar>
	);
}
