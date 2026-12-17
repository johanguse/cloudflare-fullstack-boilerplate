import { GeneralError } from "@client/components/errors/GeneralError";
import { NotFoundError } from "@client/components/errors/NotFoundError";
import { NavigationProgress } from "@client/components/layout/NavigationProgress";
import { SessionSync } from "@client/components/layout/SessionSync";
import { ThemeProvider } from "@client/components/layout/ThemeProvider";
import { Toaster } from "@client/components/ui/sonner";
import { queryClient, trpc, trpcClient } from "@client/lib/trpc-client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// Devtools are dev-only; the lazy imports keep them out of production chunks.
const Devtools = import.meta.env.DEV
	? lazy(async () => {
			const [{ TanStackRouterDevtools }, { ReactQueryDevtools }] =
				await Promise.all([
					import("@tanstack/react-router-devtools"),
					import("@tanstack/react-query-devtools"),
				]);
			return {
				default: () => (
					<>
						<TanStackRouterDevtools
							position="bottom-right"
							// Stacked above the React Query toggle in the same corner.
							toggleButtonProps={{ style: { bottom: "3.75rem" } }}
						/>
						<ReactQueryDevtools buttonPosition="bottom-right" />
					</>
				),
			};
		})
	: () => null;

export const Route = createRootRoute({
	component: RootComponent,
	errorComponent: GeneralError,
	notFoundComponent: NotFoundError,
});

function RootComponent() {
	return (
		<trpc.Provider client={trpcClient} queryClient={queryClient}>
			<QueryClientProvider client={queryClient}>
				<ThemeProvider>
					<NavigationProgress />
					<SessionSync />
					<Outlet />
					<Toaster richColors position="top-right" />
					<Suspense>
						<Devtools />
					</Suspense>
				</ThemeProvider>
			</QueryClientProvider>
		</trpc.Provider>
	);
}
