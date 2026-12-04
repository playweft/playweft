import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  readSettings,
  updateSettings,
  SETTINGS_STORAGE_KEY,
  type ColorScheme,
} from "./settings";

export type ColorSchemePreference = ColorScheme | "system";
interface AppearanceContextValue {
  preference: ColorSchemePreference;
  setPreference(value: ColorSchemePreference): void;
}
const AppearanceContext = createContext<AppearanceContextValue | undefined>(
  undefined,
);
function readPreference(): ColorSchemePreference {
  try {
    return readSettings().colorScheme ?? "system";
  } catch {
    return "system";
  }
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [preference, updatePreference] = useState(readPreference);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const scheme =
    preference === "system" ? (systemDark ? "dark" : "light") : preference;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.colorScheme = scheme;
    if (!root.classList.contains("game-running")) {
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", scheme === "dark" ? "#121212" : "#ffffff");
    }
  }, [scheme]);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => setSystemDark(query.matches);
    const onStorage = (event: StorageEvent) => {
      if (event.key === SETTINGS_STORAGE_KEY || event.key === null)
        updatePreference(readPreference());
    };
    onSystemChange();
    query.addEventListener("change", onSystemChange);
    window.addEventListener("storage", onStorage);
    return () => {
      query.removeEventListener("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const setPreference = useCallback((value: ColorSchemePreference) => {
    if (!["system", "light", "dark"].includes(value)) return;
    updatePreference(value);
    try {
      updateSettings({ colorScheme: value === "system" ? undefined : value });
    } catch {
      /* The selection still applies for this page when storage is unavailable. */
    }
  }, []);
  const context = useMemo(
    () => ({ preference, setPreference }),
    [preference, setPreference],
  );
  return (
    <AppearanceContext.Provider value={context}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance(): AppearanceContextValue {
  const value = useContext(AppearanceContext);
  if (!value)
    throw new Error("useAppearance must be used inside AppearanceProvider");
  return value;
}
