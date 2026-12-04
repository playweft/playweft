export const SETTINGS_STORAGE_KEY = "playweft:settings:v1";

export const locales = ["en", "zh-CN"] as const;
export type Locale = (typeof locales)[number];
export type ColorScheme = "light" | "dark";

export const appLoadPolicies = [
  "cache-disabled",
  "network-first",
  "update-prompt",
  "local-only",
] as const;
export type AppLoadPolicy = (typeof appLoadPolicies)[number];

interface StoredSettings {
  locale?: Locale;
  appLoadPolicy?: AppLoadPolicy;
  colorScheme?: ColorScheme;
}

export function isAppLoadPolicy(value: unknown): value is AppLoadPolicy {
  return (
    typeof value === "string" &&
    appLoadPolicies.includes(value as AppLoadPolicy)
  );
}

export function readSettings(): StoredSettings {
  const value = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
      return {};
    const { locale, appLoadPolicy, colorScheme } = parsed as Record<
      string,
      unknown
    >;
    return {
      ...(locale === "en" || locale === "zh-CN" ? { locale } : {}),
      ...(isAppLoadPolicy(appLoadPolicy) ? { appLoadPolicy } : {}),
      ...(colorScheme === "light" || colorScheme === "dark"
        ? { colorScheme }
        : {}),
    };
  } catch {
    return {};
  }
}

export function updateSettings(settings: Partial<StoredSettings>): void {
  window.localStorage.setItem(
    SETTINGS_STORAGE_KEY,
    JSON.stringify({ ...readSettings(), ...settings }),
  );
}
