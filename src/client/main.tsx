import { GeneralError } from "@client/components/errors/GeneralError";
import { NotFoundError } from "@client/components/errors/NotFoundError";
import { captureMarketingParams } from "@client/lib/billing/marketing-params";
import {
	setNavigationHandler,
	setUnauthorizedHandler,
} from "@client/lib/trpc-client";
import * as Sentry from "@sentry/react";
import { getSentryDataCollection } from "@shared/sentry";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import posthog from "posthog-js";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { routeTree } from "./routeTree.gen";
import "./lib/i18n";
import "./index.css";

const viteEnv = import.meta.env.VITE_ENVIRONMENT ?? "local";
const sentryDsn = import.meta.env.VITE_SENTRY_DSN;
if (sentryDsn) {
	Sentry.init({
		dsn: sentryDsn,
		environment: viteEnv,
		integrations: [Sentry.browserTracingIntegration()],
		tracesSampleRate: viteEnv === "production" ? 0.2 : 1.0,
		dataCollection: getSentryDataCollection(),
		// Browser noise that is never actionable: extensions, aborted fetches on
		// navigation, and ResizeObserver loop warnings.
		ignoreErrors: [
			"ResizeObserver loop limit exceeded",
			"ResizeObserver loop completed with undelivered notifications",
			"AbortError",
		],
		denyUrls: [/^chrome-extension:\/\//, /^moz-extension:\/\//],
	});
}

const posthogKey = import.meta.env.VITE_POSTHOG_KEY;
if (posthogKey) {
	posthog.init(posthogKey, {
		api_host: import.meta.env.VITE_POSTHOG_HOST ?? "https://us.i.posthog.com",
		person_profiles: "identified_only",
		// SPA: capture a pageview on every client-side route change, not only
		// the initial document load.
		capture_pageview: "history_change",
	});
}

// Keep ?plan= / ?promo= from marketing links across sign-up and OAuth.
captureMarketingParams();

// After a deploy, the previous build's hashed chunks no longer exist; a stale
// tab's lazy import then fails. Reload once to pick up the new build. The time
// guard stops a reload loop if the chunk is genuinely broken.
window.addEventListener("vite:preloadError", (event) => {
	const key = "app:chunk-reload-at";
	const last = Number(sessionStorage.getItem(key) ?? 0);
	if (Date.now() - last < 30_000) return;
	sessionStorage.setItem(key, String(Date.now()));
	event.preventDefault();
	window.location.reload();
});

const router = createRouter({
	routeTree,
	defaultPreload: "intent",
	defaultErrorComponent: GeneralError,
	defaultNotFoundComponent: NotFoundError,
});

// An expired session surfaces as a tRPC 401: send the user to sign in and
// bring them back to where they were.
setUnauthorizedHandler(() => {
	const { pathname, searchStr } = router.state.location;
	if (pathname === "/login") return;
	void router.navigate({
		to: "/login",
		search: { redirect: `${pathname}${searchStr}` },
	});
});

setNavigationHandler((path) => void router.navigate({ href: path }));

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("#root element not found");

const appTree = (
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>
);

ReactDOM.createRoot(rootElement).render(
	sentryDsn ? (
		<Sentry.ErrorBoundary fallback={<GeneralError />}>
			{appTree}
		</Sentry.ErrorBoundary>
	) : (
		appTree
	),
);
