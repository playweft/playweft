import { useAppearance, type ColorSchemePreference } from "@/app/appearance";
import { localeDisplayName, locales, useI18n, type Locale } from "@/app/i18n";
import SettingsPanel from "./SettingsPanel";
import SettingsSelect from "./SettingsSelect";

export default function AppearanceDialog({ onBack }: { onBack(): void }) {
  const { preference, setPreference } = useAppearance();
  const { locale, setLocale, t } = useI18n();
  return (
    <SettingsPanel title={t("appearance")} onBack={onBack} slide>
      <main className="settings-dialog-scroll">
        <div className="settings-dialog-content">
          <section className="settings-card" aria-label={t("appearance")}>
            <SettingsSelect
              id="settings-color-scheme"
              name="colorScheme"
              label={t("darkMode")}
              value={preference}
              onChange={(value) =>
                setPreference(value as ColorSchemePreference)
              }
            >
              <option value="system">{t("followSystem")}</option>
              <option value="dark">{t("darkModeOn")}</option>
              <option value="light">{t("darkModeOff")}</option>
            </SettingsSelect>
            <SettingsSelect
              id="settings-language"
              name="locale"
              label={t("language")}
              value={locale}
              onChange={(value) => setLocale(value as Locale)}
            >
              {locales.map((value) => (
                <option key={value} value={value} lang={value}>
                  {localeDisplayName(value)}
                </option>
              ))}
            </SettingsSelect>
          </section>
        </div>
      </main>
    </SettingsPanel>
  );
}
