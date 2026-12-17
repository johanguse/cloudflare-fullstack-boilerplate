// Runs synchronously before first paint so the saved theme and language apply
// without a flash. Kept as a same-origin file because the CSP forbids inline
// scripts. Must stay in sync with ThemeProvider (storage key "theme").
(function () {
	try {
		var theme = localStorage.getItem("theme") || "system";
		var dark =
			theme === "dark" ||
			(theme === "system" &&
				window.matchMedia("(prefers-color-scheme: dark)").matches);
		var root = document.documentElement;
		root.classList.toggle("dark", dark);
		root.style.colorScheme = dark ? "dark" : "light";
		var lng = localStorage.getItem("i18nextLng");
		if (lng) root.lang = lng;
	} catch (_) {}
})();
