import { useSyncExternalStore } from "react";

const DESKTOP_MEDIA_QUERY = "(min-width: 1024px)";

const subscribe = (onStoreChange: () => void): (() => void) => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }

  const mediaQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => {
    mediaQuery.removeEventListener("change", onStoreChange);
  };
};

const getSnapshot = (): boolean => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
};

const getServerSnapshot = (): boolean => false;

/**
 * Returns true when viewport width matches the desktop breakpoint (>= 1024px).
 * Allows rendering a single active navigation bar (header on desktop, bottom bar on mobile)
 * so interactive data-testid attributes stay unique in the DOM.
 */
export const useIsDesktop = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
