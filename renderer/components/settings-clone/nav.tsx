import { createContext, useContext, useEffect, useRef } from "react";
import { NavigationButtonGroup } from "@glaze/core/components";

/**
 * Shared back/forward navigation for the tool window. `SettingsCloneView` owns
 * the history stack and provides this; every pane toolbar renders `<BackForward/>`
 * so the traffic-light-style arrows actually move through visited pages.
 */
export interface NavState {
  canGoBack: boolean;
  canGoForward: boolean;
  goBack: () => void;
  goForward: () => void;
  /** Jump straight to a page by its sidebar label (used by the home launcher). */
  navigate: (page: string) => void;
  /** A step-back handler set by the active pane (e.g. result → tool start). */
  paneBack: (() => void) | null;
  registerBack: (handler: (() => void) | null) => void;
}

const NavContext = createContext<NavState>({
  canGoBack: false,
  canGoForward: false,
  goBack: () => {},
  goForward: () => {},
  navigate: () => {},
  paneBack: null,
  registerBack: () => {},
});

export const NavProvider = NavContext.Provider;

export function useNav(): NavState {
  return useContext(NavContext);
}

/**
 * Let a pane intercept the toolbar Back arrow for its own internal steps. While
 * `active`, Back runs `onBack` (e.g. return from the result screen to the tool's
 * start) instead of navigating pages. Cleans up automatically on unmount.
 */
export function useStepBack(active: boolean, onBack: () => void): void {
  const { registerBack } = useNav();
  const cb = useRef(onBack);
  cb.current = onBack;
  useEffect(() => {
    if (!active) {
      return;
    }
    registerBack(() => cb.current());
    return () => registerBack(null);
  }, [active, registerBack]);
}

/** The back/forward arrows for a pane toolbar, wired to the shared history. */
export function BackForward() {
  const nav = useNav();
  // Prefer a pane's own step-back (result → start); fall back to page history.
  const canGoBack = nav.paneBack !== null || nav.canGoBack;
  const onGoBack = () => {
    if (nav.paneBack) {
      nav.paneBack();
    } else {
      nav.goBack();
    }
  };
  return (
    <NavigationButtonGroup
      variant="glass"
      canGoBack={canGoBack}
      canGoForward={nav.canGoForward}
      onGoBack={onGoBack}
      onGoForward={nav.goForward}
    />
  );
}
