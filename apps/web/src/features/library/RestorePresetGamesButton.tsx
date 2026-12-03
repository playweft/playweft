import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import Dialog from "@/components/Dialog";
import ErrorToast from "@/components/ErrorToast";
import { useI18n } from "@/app/i18n";
import { siteConfig } from "@/app/site-config";
import { loadGameSources } from "./game-list";
import { restorePresetGames } from "./game-library";

export default function RestorePresetGamesButton() {
  const { t } = useI18n();
  const [confirm, setConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  const restore = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(undefined);
    try {
      const result = await loadGameSources(siteConfig.featuredGames, {
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      if (result.failures.length) {
        setError(t("libraryLoadError"));
        return;
      }
      try {
        restorePresetGames(result.games);
      } catch {
        setError(t("librarySaveError"));
      }
    } catch {
      if (!controller.signal.aborted) setError(t("libraryLoadError"));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };
  return (
    <>
      <button
        className="settings-list-item settings-list-button"
        type="button"
        disabled={loading}
        onClick={() => setConfirm(true)}
      >
        <span>{t("restorePresetGames")}</span>
        {loading ? (
          <span className="settings-list-value">{t("loadingGames")}</span>
        ) : (
          <ChevronRight
            className="settings-select-chevron"
            size={18}
            aria-hidden="true"
          />
        )}
      </button>
      {confirm && (
        <Dialog
          title={t("restorePresetGames")}
          onDismiss={() => setConfirm(false)}
          actionsLayout="split"
          actions={[
            { label: t("cancel") },
            {
              label: t("restore"),
              variant: "primary",
              onSelect: () => void restore(),
            },
          ]}
        >
          <p>{t("restorePresetGamesQuestion")}</p>
        </Dialog>
      )}
      {error && (
        <ErrorToast message={error} onDismiss={() => setError(undefined)} />
      )}
    </>
  );
}
