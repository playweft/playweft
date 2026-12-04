import { useEffect, useRef, useState } from "react";
import Dialog, { type DialogHandle } from "@/components/Dialog";
import { useI18n } from "@/app/i18n";
import { addLibraryGames, readLibrary } from "./game-library";
import GameTile from "./GameTile";
import {
  collectionUrl,
  loadGameSources,
  type GameListResult,
} from "./game-list";

/** A collection is an import document, never a persisted user-facing container. */
export default function CollectionImportDialog({
  url: rawUrl,
  onDismiss,
  onAdded,
}: {
  url: string;
  onDismiss(): void;
  onAdded(count: number): void;
}) {
  const { t } = useI18n();
  const dialog = useRef<DialogHandle>(null);
  const submitted = useRef(false);
  const [closing, setClosing] = useState(false);
  const [games, setGames] = useState<GameListResult["games"]>([]);
  const [result, setResult] = useState<GameListResult>();
  const [loadError, setLoadError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [revision, setRevision] = useState(0);
  let url: string | undefined;
  try {
    url = collectionUrl(rawUrl);
  } catch {
    /* Show invalid URLs without fetching them. */
  }
  useEffect(() => {
    setResult(undefined);
    setGames([]);
    setLoadError(undefined);
    setSaveError(undefined);
    if (!url) {
      setLoadError(t("collectionInvalidUrl"));
      return;
    }
    const controller = new AbortController();
    void loadGameSources([{ listUrl: url }], {
      signal: controller.signal,
      onUpdate: setGames,
    })
      .then((result) => {
        if (!controller.signal.aborted) {
          setGames(result.games);
          setResult(result);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(t("collectionLoadError"));
      });
    return () => controller.abort();
  }, [url, revision]);
  const loading = !result && !loadError;
  const failed = Boolean(
    loadError || (result?.failures.length && !games.length),
  );
  return (
    <Dialog
      ref={dialog}
      title={t("addGames")}
      size="large"
      onDismiss={onDismiss}
      footer={
        <footer className="dialog-split-actions">
          <button type="button" onClick={() => dialog.current?.close()}>
            {t("cancel")}
          </button>
          <button
            type="submit"
            form="game-import-form"
            disabled={loading || failed || !games.length || closing}
          >
            {t("addGames")}
          </button>
        </footer>
      }
    >
      <form
        id="game-import-form"
        className="game-import-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (loading || failed || !games.length || submitted.current) return;
          try {
            const previous = readLibrary();
            const next = addLibraryGames(games);
            const count = next.addedGames.length - previous.addedGames.length;
            submitted.current = true;
            setClosing(true);
            dialog.current?.close(() => onAdded(count));
          } catch {
            setSaveError(t("librarySaveError"));
          }
        }}
      >
        {url && (
          <a
            className="game-import-source"
            href={url}
            target="_blank"
            rel="noreferrer"
          >
            {new URL(url).hostname}
          </a>
        )}
        <p role="status">
          {loading
            ? t("loadingGames")
            : t("gameCount", {
                count: games.length,
                suffix: games.length === 1 ? "" : "s",
              })}
        </p>
        {loadError || saveError || result?.failures.length ? (
          <div role="alert" className="library-error">
            <p>
              {loadError ??
                saveError ??
                (failed
                  ? t("collectionLoadError")
                  : t("collectionPartialFailure", {
                      count: result!.failures.length,
                    }))}
            </p>
            {!saveError && (
              <button
                type="button"
                className="library-text-button"
                onClick={() => setRevision((value) => value + 1)}
              >
                {t("retry")}
              </button>
            )}
          </div>
        ) : null}
        {!loading && !failed && !games.length && <p>{t("gameListEmpty")}</p>}
        <ul
          className="shelf-row game-import-preview"
          aria-label={t("gameLibrary")}
        >
          {games.map((game) => (
            <li key={game.manifestId} className="shelf-game">
              <GameTile game={game} />
            </li>
          ))}
        </ul>
      </form>
    </Dialog>
  );
}
