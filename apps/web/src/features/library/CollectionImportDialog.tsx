import { useEffect, useState } from "react";
import Dialog from "@/components/Dialog";
import { localizeGameName, useI18n } from "@/app/i18n";
import { addLibraryGames, type StoredLibrary } from "./game-library";
import {
  collectionUrl,
  loadGameSources,
  type GameListResult,
} from "./game-list";

/** A collection is an import document, never a persisted user-facing container. */
export default function CollectionImportDialog({
  url: rawUrl,
  library,
  onDismiss,
}: {
  url: string;
  library: StoredLibrary;
  onDismiss(): void;
}) {
  const { t, locale } = useI18n();
  const [games, setGames] = useState<GameListResult["games"]>([]);
  const [result, setResult] = useState<GameListResult>();
  const [loadError, setLoadError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [selection, setSelection] = useState<Record<string, boolean>>({});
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
    setSelection({});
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
  const added = new Set(library.addedGames.map((game) => game.manifestId));
  const candidates = games.filter((game) => !added.has(game.manifestId));
  const selected = candidates.filter(
    (game) => selection[game.manifestId] !== false,
  );
  const loading = !result && !loadError;
  const failed = Boolean(
    loadError || (result?.failures.length && !games.length),
  );
  const allAdded = !loading && games.length > 0 && !candidates.length;
  return (
    <Dialog
      title={t("addGames")}
      onDismiss={onDismiss}
      footer={
        <footer className="dialog-split-actions">
          <button type="button" onClick={onDismiss}>
            {t("cancel")}
          </button>
          <button
            type="submit"
            form="game-import-form"
            disabled={failed || !selected.length}
          >
            {allAdded ? t("gamesAlreadyAdded") : t("addGames")}
          </button>
        </footer>
      }
    >
      <form
        id="game-import-form"
        className="game-import-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (failed || !selected.length) return;
          try {
            addLibraryGames(selected);
            onDismiss();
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
            {new URL(url).host}
          </a>
        )}
        <p role="status">
          {loading
            ? t("loadingGames")
            : t("gameCount", {
                count: selected.length,
                suffix: selected.length === 1 ? "" : "s",
              })}
        </p>
        {loadError || saveError || result?.failures.length ? (
          <div role="alert" className="library-error">
            <p>
              {loadError ??
                saveError ??
                t("collectionPartialFailure", {
                  count: result!.failures.length,
                })}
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
        <ul className="game-import-preview">
          {games.map((game) => (
            <li key={game.manifestId}>
              <label>
                <input
                  type="checkbox"
                  name="import-game"
                  disabled={added.has(game.manifestId)}
                  checked={
                    !added.has(game.manifestId) &&
                    selection[game.manifestId] !== false
                  }
                  onChange={(event) =>
                    setSelection((current) => ({
                      ...current,
                      [game.manifestId]: event.target.checked,
                    }))
                  }
                />
                {game.icon && (
                  <img
                    src={game.icon}
                    alt=""
                    draggable={false}
                    referrerPolicy="no-referrer"
                  />
                )}
                <span>{localizeGameName(game, locale)}</span>
                {added.has(game.manifestId) && (
                  <small>{t("gameAlreadyAdded")}</small>
                )}
              </label>
            </li>
          ))}
        </ul>
      </form>
    </Dialog>
  );
}
