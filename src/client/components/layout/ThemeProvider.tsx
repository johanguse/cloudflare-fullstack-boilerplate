import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";

export type Theme = "light" | "dark" | "system";
type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "theme";
const DEFAULT_THEME: Theme = "system";
const DARK_QUERY = "(prefers-color-scheme: dark)";

interface ThemeContextValue {
	theme: Theme;
	/** The theme actually applied, with "system" resolved via the OS setting. */
	resolvedTheme: ResolvedTheme;
	setTheme: (theme: Theme) => void;
	resetTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
	theme: DEFAULT_THEME,
	resolvedTheme: "light",
	setTheme: () => {},
	resetTheme: () => {},
});

function readStoredTheme(): Theme {
	const stored = localStorage.getItem(STORAGE_KEY);
	return stored === "light" || stored === "dark" || stored === "system"
		? stored
		: DEFAULT_THEME;
}

function systemTheme(): ResolvedTheme {
	return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

/** Keep the browser UI (mobile address bar) in sync with the page background. */
function syncThemeColorMeta() {
	const meta = document.querySelector<HTMLMetaElement>(
		'meta[name="theme-color"]',
	);
	if (!meta) return;
	const background = getComputedStyle(document.body).backgroundColor;
	if (background) meta.content = background;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
	const [theme, setThemeState] = useState<Theme>(readStoredTheme);
	const [osTheme, setOsTheme] = useState<ResolvedTheme>(systemTheme);
	const resolvedTheme = theme === "system" ? osTheme : theme;

	// Follow OS changes live while the user is on "system".
	useEffect(() => {
		const query = window.matchMedia(DARK_QUERY);
		const onChange = () => setOsTheme(query.matches ? "dark" : "light");
		query.addEventListener("change", onChange);
		return () => query.removeEventListener("change", onChange);
	}, []);

	useEffect(() => {
		const root = document.documentElement;
		root.classList.toggle("dark", resolvedTheme === "dark");
		root.style.colorScheme = resolvedTheme;
		syncThemeColorMeta();
	}, [resolvedTheme]);

	const setTheme = useCallback((next: Theme) => {
		localStorage.setItem(STORAGE_KEY, next);
		setThemeState(next);
	}, []);

	const resetTheme = useCallback(() => {
		localStorage.removeItem(STORAGE_KEY);
		setThemeState(DEFAULT_THEME);
	}, []);

	const value = useMemo(
		() => ({ theme, resolvedTheme, setTheme, resetTheme }),
		[theme, resolvedTheme, setTheme, resetTheme],
	);

	return (
		<ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
	);
}

export function useTheme() {
	return useContext(ThemeContext);
}
