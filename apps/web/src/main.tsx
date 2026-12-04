import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import GamepadNavigation from "@/features/input/GamepadNavigation";
import GameIconFilters from "@/features/game/GameIconFilters";
import App from "@/app/App";
import { I18nProvider } from "@/app/i18n";
import { AppearanceProvider } from "@/app/appearance";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppearanceProvider>
      <GameIconFilters />
      <I18nProvider>
        <App />
        <GamepadNavigation />
      </I18nProvider>
    </AppearanceProvider>
  </StrictMode>,
);
