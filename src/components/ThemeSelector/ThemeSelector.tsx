import type { KeyboardEvent, ReactElement } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { applyTheme, getStoredTheme } from "../../lib/theme";

const RECOMMENDED_THEMES = ["light", "dark", "purplewind", "valentine"] as const;

const DARK_THEMES = new Set<string>([
  "dark",
  "synthwave",
  "halloween",
  "forest",
  "aqua",
  "black",
  "luxury",
  "dracula",
  "business",
  "night",
  "coffee",
  "dim",
  "sunset",
]);

const ALL_THEMES = [
  "light",
  "dark",
  "cupcake",
  "bumblebee",
  "emerald",
  "corporate",
  "synthwave",
  "retro",
  "cyberpunk",
  "valentine",
  "halloween",
  "garden",
  "forest",
  "aqua",
  "lofi",
  "pastel",
  "fantasy",
  "wireframe",
  "black",
  "luxury",
  "dracula",
  "cmyk",
  "autumn",
  "business",
  "acid",
  "lemonade",
  "night",
  "coffee",
  "winter",
  "dim",
  "nord",
  "sunset",
  "purplewind",
] as const;

const formatThemeLabel = (theme: string): string =>
  theme.charAt(0).toUpperCase() + theme.slice(1);

const ThemeSwatches = ({ theme }: { theme: string }): ReactElement => (
  <span
    data-theme={theme}
    className="inline-flex items-center gap-1 rounded-md border px-1.5 py-1 shrink-0"
    style={{
      backgroundColor: "var(--color-base-100)",
      borderColor: "var(--color-base-300)",
    }}
    aria-hidden="true"
  >
    <span className="h-2.5 w-2.5 rounded-full bg-primary" />
    <span className="h-2.5 w-2.5 rounded-full bg-secondary" />
    <span className="h-2.5 w-2.5 rounded-full bg-accent" />
    <span className="h-2.5 w-2.5 rounded-full bg-base-content" />
  </span>
);

const ThemeSelector = (): ReactElement => {
  const [currentTheme, setCurrentTheme] = useState<string>(() => getStoredTheme());
  const [searchQuery, setSearchQuery] = useState<string>("");

  const setDrawerOpen = useCallback((nextOpen: boolean): void => {
    const drawerToggle = document.getElementById("theme-drawer") as HTMLInputElement | null;
    if (!drawerToggle) return;
    drawerToggle.checked = nextOpen;
    drawerToggle.dispatchEvent(new Event("change", { bubbles: true }));
  }, []);

  const toggleDrawer = useCallback((): void => {
    const drawerToggle = document.getElementById("theme-drawer") as HTMLInputElement | null;
    if (!drawerToggle) return;
    setDrawerOpen(!drawerToggle.checked);
  }, [setDrawerOpen]);

  useEffect(() => {
    applyTheme(currentTheme);
  }, [currentTheme]);

  const groupedThemes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const matches = (theme: string): boolean =>
      query.length === 0 || theme.toLowerCase().includes(query);

    const recommendedSet = new Set<string>(RECOMMENDED_THEMES);
    const recommended = RECOMMENDED_THEMES.filter(matches);
    const light = ALL_THEMES.filter(
      (theme) => !recommendedSet.has(theme) && !DARK_THEMES.has(theme) && matches(theme),
    );
    const dark = ALL_THEMES.filter(
      (theme) => !recommendedSet.has(theme) && DARK_THEMES.has(theme) && matches(theme),
    );

    return [
      { id: "recommended", label: "Recomendados", themes: recommended },
      { id: "light", label: "Claros", themes: light },
      { id: "dark", label: "Escuros", themes: dark },
    ].filter((group) => group.themes.length > 0);
  }, [searchQuery]);

  const renderThemeItem = (theme: string): ReactElement => {
    const isSelected = currentTheme === theme;
    const label = formatThemeLabel(theme);

    return (
      <li key={theme}>
        <label
          className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 min-h-11 cursor-pointer border transition-colors ${
            isSelected
              ? "border-primary bg-primary/15 text-base-content font-semibold"
              : "border-transparent hover:bg-base-300/60 text-base-content"
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <input
              type="radio"
              name="theme-dropdown"
              className="theme-controller radio radio-xs radio-primary shrink-0"
              aria-label={label}
              value={theme}
              checked={isSelected}
              onChange={() => setCurrentTheme(theme)}
              data-testid={`theme-option-${theme}`}
            />
            <span className="text-sm truncate">{label}</span>
          </span>
          <ThemeSwatches theme={theme} />
        </label>
      </li>
    );
  };

  return (
    <div className="w-full" data-testid="theme-selector">
      <div className="drawer drawer-end">
        <input
          id="theme-drawer"
          type="checkbox"
          className="drawer-toggle"
          data-testid="theme-drawer-toggle"
          tabIndex={-1}
        />
        <div className="drawer-content">
          <label
            htmlFor="theme-drawer"
            className="btn btn-ghost border border-base-300 bg-base-100 hover:bg-base-200 w-full min-h-11 h-auto py-2.5 px-3 flex items-center justify-between gap-2 text-sm font-medium text-base-content"
            role="button"
            aria-label="Temas"
            data-testid="theme-button"
            tabIndex={0}
            onKeyDown={(event: KeyboardEvent<HTMLLabelElement>) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggleDrawer();
              }
            }}
          >
            <span className="flex flex-col items-start text-left min-w-0">
              <span className="text-sm font-semibold leading-tight">Temas</span>
              <span className="text-xs text-base-content/70 leading-tight mt-0.5 truncate">
                {formatThemeLabel(currentTheme)}
              </span>
            </span>
            <span className="flex items-center gap-2 shrink-0">
              <ThemeSwatches theme={currentTheme} />
              <span className="text-base text-base-content/60" aria-hidden="true">
                {"\u203A"}
              </span>
            </span>
          </label>
        </div>
        <div className="drawer-side z-50">
          <label
            htmlFor="theme-drawer"
            className="drawer-overlay"
            aria-label="Fechar seletor de temas"
            data-testid="theme-drawer-overlay"
          />
          <div className="bg-base-200 text-base-content min-h-full w-80 max-w-[92vw] flex flex-col border-l border-base-300">
            <div className="sticky top-0 z-10 bg-base-200 border-b border-base-300 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-base-content">Escolher tema</h3>
                  <p className="text-xs text-base-content/70">
                    Ativo: {formatThemeLabel(currentTheme)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="btn btn-ghost btn-sm btn-circle min-h-11 min-w-11 h-11 w-11 sm:min-h-8 sm:min-w-8 sm:h-8 sm:w-8"
                  aria-label="Fechar seletor de temas"
                  data-testid="theme-drawer-close"
                >
                  ✕
                </button>
              </div>
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Buscar tema..."
                aria-label="Buscar tema"
                data-testid="theme-search-input"
                className="input input-bordered input-sm w-full min-h-10"
              />
            </div>

            <ul
              className="menu w-full p-3 pb-[calc(2.5rem_+_env(safe-area-inset-bottom))] space-y-3 flex-1 overflow-y-auto"
              data-testid="theme-menu"
            >
              {groupedThemes.length === 0 ? (
                <li className="px-3 py-6 text-center text-xs text-base-content/70">
                  Nenhum tema encontrado.
                </li>
              ) : (
                groupedThemes.map((group) => (
                  <li key={group.id} className="space-y-1">
                    <span className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-base-content/70 pointer-events-none">
                      {group.label}
                    </span>
                    <ul className="space-y-1 ml-0 pl-0 before:hidden">
                      {group.themes.map(renderThemeItem)}
                    </ul>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThemeSelector;
