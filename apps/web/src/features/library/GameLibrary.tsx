import { useI18n } from "@/app/i18n";
import { RefreshCw } from "lucide-react";
import GameShelf, { type GameShelfKind, type ShelfGame } from "./GameShelf";
import type { MenuPosition } from "@/components/Menu";
import CollectionImportDialog from "./CollectionImportDialog";
import type { useGameLibrary } from "./use-game-library";

export default function GameLibrary({
  state,
  externalUrl,
  onDismissExternal,
  onGamesAdded,
  onSelect,
  onOpenMenu,
  activeKind,
  activeGameId,
}: {
  state: ReturnType<typeof useGameLibrary>;
  externalUrl?: string;
  onDismissExternal(): void;
  onGamesAdded(count: number): void;
  onSelect(game: ShelfGame): void;
  onOpenMenu(
    game: ShelfGame,
    kind: GameShelfKind,
    position: MenuPosition,
    anchor: HTMLElement,
  ): void;
  activeKind?: GameShelfKind;
  activeGameId?: string;
}) {
  const { t } = useI18n();
  return (
    <section className="game-library" aria-labelledby="game-library-title">
      <div className="shelf-heading game-library-heading">
        <h2 id="game-library-title">{t("gameLibrary")}</h2>
        {state.loading ? (
          <span
            className="library-loading"
            role="status"
            aria-label={t("loadingGames")}
            title={t("loadingGames")}
          >
            <span className="loading-spinner" aria-hidden="true" />
          </span>
        ) : state.error && state.games.length > 0 ? (
          <button
            className="library-retry"
            type="button"
            aria-label={t("retry")}
            title={t("retry")}
            onClick={state.retry}
          >
            <RefreshCw size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {!state.games.length ? (
        <div className="library-empty" role="status" aria-busy={state.loading}>
          {!state.loading &&
            (state.error ? (
              <div className="library-empty-message">
                <span>{t("libraryUnavailable")}</span>
                <button
                  className="library-text-button"
                  type="button"
                  onClick={state.retry}
                >
                  {t("retry")}
                </button>
              </div>
            ) : (
              t("libraryEmpty")
            ))}
        </div>
      ) : (
        <GameShelf
          title={t("gameLibrary")}
          showTitle={false}
          kind="library"
          games={state.games}
          activeGameId={activeKind === "library" ? activeGameId : undefined}
          onSelect={onSelect}
          onOpenMenu={onOpenMenu}
        />
      )}
      {externalUrl !== undefined && (
        <CollectionImportDialog
          key={externalUrl}
          url={externalUrl}
          onDismiss={onDismissExternal}
          onAdded={onGamesAdded}
        />
      )}
    </section>
  );
}
