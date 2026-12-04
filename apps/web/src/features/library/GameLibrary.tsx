import { useI18n } from "@/app/i18n";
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
      <div className="shelf-heading">
        <h2 id="game-library-title">{t("gameLibrary")}</h2>
      </div>
      {state.loading && (
        <p className="library-status" role="status">
          {t("loadingGames")}
        </p>
      )}
      {state.error && (
        <div className="library-error" role="alert">
          <p>{state.error}</p>
          <button
            className="library-text-button"
            type="button"
            onClick={state.retry}
          >
            {t("retry")}
          </button>
        </div>
      )}
      {!state.loading && !state.error && !state.games.length && (
        <p className="library-status">{t("libraryEmpty")}</p>
      )}
      <GameShelf
        title={t("gameLibrary")}
        showTitle={false}
        kind="library"
        games={state.games}
        activeGameId={activeKind === "library" ? activeGameId : undefined}
        onSelect={onSelect}
        onOpenMenu={onOpenMenu}
      />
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
