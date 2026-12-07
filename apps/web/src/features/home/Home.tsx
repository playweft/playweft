import SiteBanners from "./SiteBanners";
import MobileSearch, { type SearchDialogHandle } from "./MobileSearch";
import { Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createGuestSession,
  type PlatformSessionStatus,
} from "@/platform/platform-api";
import { useGameLibrary } from "@/features/library/use-game-library";
import GameLibrary from "@/features/library/GameLibrary";
import { uniqueGames } from "@/features/library/game-list";
import { removeLibraryGame } from "@/features/library/game-library";
import ErrorToast from "@/components/ErrorToast";
import GameIcon from "@/features/game/GameIcon";
import GameHelpDialog from "@/features/game/GameHelpDialog";
import GameInfoPanel from "@/features/game/GameInfoPanel";
import GameMenu from "@/features/library/GameMenu";
import GameShelf, {
  type GameShelfKind,
  type ShelfGame,
  type ShelfGamePhase,
} from "@/features/library/GameShelf";
import LaunchChoiceDialog from "@/features/home/LaunchChoiceDialog";
import PlayerProfileMenu from "@/features/account/PlayerProfileMenu";
import UnsupportedGameDialog from "@/features/home/UnsupportedGameDialog";
import {
  UnsupportedGameUrlError,
  probeGame,
} from "@/features/game/game-discovery";
import { createGameRoom } from "@/features/game/room-creation";
import { gameLaunchMode } from "@/features/game/game-launch-mode";
import { gameLaunchPath } from "@/features/game/game-launch-link";
import { roomIdFromInput } from "@/features/room/room-code";
import { parseLaunchInput } from "./launch-input";
import { normalizeLibraryGame } from "@/features/library/library-game";
import {
  persistFavoriteGames,
  readFavoriteGames,
} from "@/features/library/favorite-games";
import type { DiscoveredGame as RecentGame } from "@/features/game/game-manifest";
import { localizeGameDescription, localizeGameName, useI18n } from "@/app/i18n";
import type { MenuPosition } from "@/components/Menu";
import {
  persistRecentGames,
  readRecentGames,
  saveRecentGame,
} from "@/features/library/recent-games";

interface HomeProps {
  location: string;
  active: boolean;
  platformSession?: PlatformSessionStatus;
  externalGameUrl?: string;
  externalGameMode?: string;
  externalCollectionUrl?: string;
  suppressGameShelves: boolean;
  nickname: string;
  waitForIdentity(): Promise<string>;
  onNavigate(
    path: string,
    replace?: boolean,
    state?: Record<string, unknown>,
  ): void;
  onBeginEntry(): () => boolean;
  onClaimExternalGameUrl(url: string): boolean;
  onEntryStatus(status: string | undefined): void;
  onNicknameChange(value: string): void;
  onPlaySolo(game: RecentGame): void;
  onGamesAdded(count: number): void;
}

interface LaunchFromValueOptions {
  fromRoute?: boolean;
  mode?: string;
  populateInputOnFailure?: boolean;
}

export default function Home({
  location,
  active,
  platformSession,
  externalGameUrl,
  externalGameMode,
  externalCollectionUrl,
  suppressGameShelves,
  nickname,
  waitForIdentity,
  onNavigate,
  onBeginEntry,
  onClaimExternalGameUrl,
  onEntryStatus,
  onNicknameChange,
  onPlaySolo,
  onGamesAdded,
}: HomeProps) {
  const { locale, t } = useI18n();
  const [gameUrl, setGameUrl] = useState("");
  const searchDialog = useRef<SearchDialogHandle>(null);
  const desktopSearch = useRef<HTMLFormElement>(null);
  const [recentGames, setRecentGames] = useState(readRecentGames);
  const [renderedRecentGames, setRenderedRecentGames] = useState(recentGames);
  const [recentGamePhases, setRecentGamePhases] = useState<
    Record<string, ShelfGamePhase>
  >({});
  const [favoriteGames, setFavoriteGames] = useState(readFavoriteGames);
  const [renderedFavoriteGames, setRenderedFavoriteGames] =
    useState(favoriteGames);
  const [favoriteGamePhases, setFavoriteGamePhases] = useState<
    Record<string, ShelfGamePhase>
  >({});
  const gameLibrary = useGameLibrary(!suppressGameShelves);
  const searchableGames = uniqueGames([
    ...gameLibrary.games,
    ...favoriteGames,
    ...recentGames,
  ]);
  const searchInput = parseLaunchInput(gameUrl);
  const searchQuery =
    searchInput.kind === "search" ? searchInput.query.toLocaleLowerCase() : "";
  const searchResults = searchQuery
    ? searchableGames.filter((game) =>
        [
          game.name,
          ...Object.values(game.translations ?? {}).map(
            (value) => value.name ?? "",
          ),
        ].some((name) => name.toLocaleLowerCase().includes(searchQuery)),
      )
    : [];
  const submitSearch = () => {
    if (parseLaunchInput(gameUrl).kind === "search") {
      setError(undefined);
      setUnsupportedGame(undefined);
      return false;
    }
    void launchFromValue(gameUrl);
    return true;
  };
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (gameLibrary.error) setError(gameLibrary.error);
  }, [gameLibrary.error]);
  const [gameMenu, setGameMenu] = useState<{
    game: ShelfGame;
    kind: GameShelfKind;
    position: MenuPosition;
    anchor: HTMLElement;
  }>();
  const [gameMenuClosing, setGameMenuClosing] = useState(false);
  const [gameInfo, setGameInfo] = useState<ShelfGame>();
  const [gameHelp, setGameHelp] = useState<ShelfGame>();
  const [launchChoice, setLaunchChoice] = useState<ShelfGame>();
  const [launchChoiceRoomCode, setLaunchChoiceRoomCode] = useState("");
  const [unsupportedGame, setUnsupportedGame] = useState<{
    url: string;
    error: string;
  }>();
  const favoriteIds = useMemo(
    () => new Set(favoriteGames.map((game) => game.manifestId)),
    [favoriteGames],
  );
  const refreshHistory = useCallback(() => {
    const nextRecentGames = readRecentGames();
    setRecentGames(nextRecentGames);
    setRenderedRecentGames(nextRecentGames);
    setRecentGamePhases({});
    const nextFavoriteGames = readFavoriteGames();
    setFavoriteGames(nextFavoriteGames);
    setRenderedFavoriteGames(nextFavoriteGames);
    setFavoriteGamePhases({});
  }, []);
  useEffect(() => {
    if (active) refreshHistory();
  }, [active, refreshHistory]);
  const rememberGame = (game: RecentGame) => {
    saveRecentGame(game);
    refreshHistory();
  };

  const playSolo = (game: RecentGame) => {
    rememberGame(game);
    onEntryStatus(undefined);
    onPlaySolo(game);
  };

  const joinRoomById = async (roomId: string) => {
    const cancelled = onBeginEntry();
    setError(undefined);
    setUnsupportedGame(undefined);
    try {
      const resolvedNickname = await waitForIdentity();
      await createGuestSession(resolvedNickname);
      if (cancelled()) return;
      onEntryStatus(t("loadingGame"));
      onNavigate(`/r/${roomId}`, Boolean(externalGameUrl));
    } catch (reason) {
      if (cancelled()) return;
      onEntryStatus(undefined);
      setError(message(reason, t("unexpectedError")));
    }
  };

  const createRoomForGame = async (game: RecentGame) => {
    const cancelled = onBeginEntry();
    setError(undefined);
    setUnsupportedGame(undefined);
    try {
      const room = await createGameRoom(game, waitForIdentity, cancelled);
      if (cancelled()) return;
      rememberGame(game);
      onEntryStatus(t("loadingGame"));
      onNavigate(`/r/${room.roomId}`, Boolean(externalGameUrl), {
        createdRoomId: room.roomId,
      });
    } catch (reason) {
      if (cancelled()) return;
      onEntryStatus(undefined);
      setError(message(reason, t("unexpectedError")));
    }
  };

  const launchGame = (game: ShelfGame, mode?: string) => {
    const recentGame = normalizeLibraryGame(game);
    const selectedMode = gameLaunchMode(recentGame, mode);
    if (selectedMode === "unavailable") {
      setError(t("gameModeUnavailable"));
      setLaunchChoice(recentGame);
      return;
    }
    if (selectedMode === "solo") {
      playSolo(recentGame);
      return;
    }
    if (selectedMode === "room") {
      void createRoomForGame(recentGame);
      return;
    }
    setLaunchChoice(recentGame);
    setLaunchChoiceRoomCode("");
  };

  const launchFromValue = async (
    value: string,
    {
      fromRoute = false,
      mode,
      populateInputOnFailure = false,
    }: LaunchFromValueOptions = {},
  ) => {
    const trimmed = value.trim();
    if (!fromRoute) {
      const input = parseLaunchInput(trimmed);
      if (input.kind === "search") return;
      if (input.kind === "room") {
        void joinRoomById(input.roomId);
        return;
      }
      if (input.kind === "game-link" || input.kind === "collection-link") {
        onNavigate(input.path);
        return;
      }
    }
    const roomId = roomIdFromInput(trimmed);
    if (roomId) {
      void joinRoomById(roomId);
      return;
    }
    const cancelled = onBeginEntry();
    setError(undefined);
    setUnsupportedGame(undefined);
    try {
      const game = await probeGame(trimmed, onEntryStatus, t);
      if (cancelled()) return;
      onEntryStatus(undefined);
      if (!fromRoute) {
        onNavigate(gameLaunchPath(game.manifestUrl));
        return;
      }
      launchGame(game, mode);
    } catch (reason) {
      if (cancelled()) return;
      onEntryStatus(undefined);
      if (populateInputOnFailure) setGameUrl(trimmed);
      if (reason instanceof UnsupportedGameUrlError) {
        setUnsupportedGame({ url: reason.url, error: reason.message });
      } else {
        setError(message(reason, t("unexpectedError")));
      }
    }
  };

  useEffect(() => {
    // Route changes reset launch UI without remounting the background library.
    searchDialog.current?.close();
    setLaunchChoice(undefined);
    setLaunchChoiceRoomCode("");
    setUnsupportedGame(undefined);
    setError(undefined);
    setGameMenu(undefined);
    setGameInfo(undefined);
    setGameHelp(undefined);
    if (
      !externalGameUrl ||
      !onClaimExternalGameUrl(
        `${externalGameMode ?? "choose"}:${externalGameUrl}`,
      )
    )
      return;
    void launchFromValue(externalGameUrl, {
      fromRoute: true,
      mode: externalGameMode,
      populateInputOnFailure: true,
    });
  }, [location, externalGameUrl, externalGameMode, onClaimExternalGameUrl]);

  const openGameMenu = (
    game: ShelfGame,
    kind: GameShelfKind,
    position: MenuPosition,
    anchor: HTMLElement,
  ) => {
    setGameMenuClosing(false);
    setGameMenu({ game, kind, position, anchor });
  };

  const reorderFavoriteGames = (games: ShelfGame[]) => {
    const next = persistFavoriteGames(games.map(normalizeLibraryGame));
    setFavoriteGames(next);
    setRenderedFavoriteGames(next);
    setFavoriteGamePhases({});
  };

  const toggleFavorite = (game: ShelfGame) => {
    if (favoriteIds.has(game.manifestId)) {
      const nextFavoriteGames = persistFavoriteGames(
        favoriteGames.filter((item) => item.manifestId !== game.manifestId),
      );
      setFavoriteGames(nextFavoriteGames);
      setFavoriteGamePhases((current) => ({
        ...current,
        [game.manifestId]: "exiting",
      }));
      return;
    }

    const nextFavoriteGames = persistFavoriteGames([
      normalizeLibraryGame(game),
      ...favoriteGames.filter((item) => item.manifestId !== game.manifestId),
    ]);
    setFavoriteGames(nextFavoriteGames);
    setRenderedFavoriteGames((current) => [
      nextFavoriteGames[0],
      ...current.filter((item) => item.manifestId !== game.manifestId),
    ]);
    setFavoriteGamePhases((current) => ({
      ...current,
      [game.manifestId]: "entering",
    }));
  };

  const finishFavoriteAnimation = (game: ShelfGame) => {
    const phase = favoriteGamePhases[game.manifestId];
    if (!phase) return;
    if (phase === "exiting") {
      setRenderedFavoriteGames((current) =>
        current.filter((item) => item.manifestId !== game.manifestId),
      );
    }
    setFavoriteGamePhases((current) => {
      const next = { ...current };
      delete next[game.manifestId];
      return next;
    });
  };

  const deleteRecent = (game: ShelfGame) => {
    const nextRecentGames = persistRecentGames(
      recentGames.filter((item) => item.manifestId !== game.manifestId),
    );
    setRecentGames(nextRecentGames);
    setRecentGamePhases((current) => ({
      ...current,
      [game.manifestId]: "exiting",
    }));
  };

  const finishRecentAnimation = (game: ShelfGame) => {
    if (recentGamePhases[game.manifestId] !== "exiting") return;
    setRenderedRecentGames((current) =>
      current.filter((item) => item.manifestId !== game.manifestId),
    );
    setRecentGamePhases((current) => {
      const next = { ...current };
      delete next[game.manifestId];
      return next;
    });
  };

  return (
    <div className="site-shell">
      <header className="topbar home-topbar">
        <a className="brand" href="/" aria-label={t("playweftHome")}>
          <img className="brand-mark" src="/favicon.svg" alt="" />
          <span>playweft</span>
        </a>
        <form
          ref={desktopSearch}
          className="launch-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!submitSearch())
              searchDialog.current?.open(desktopSearch.current ?? undefined);
          }}
        >
          <label className="sr-only" htmlFor="game-url">
            {t("gameUrlOrRoomCode")}
          </label>
          <div className="url-input">
            <input
              id="game-url"
              type="search"
              required
              autoComplete="off"
              enterKeyHint="go"
              placeholder={t("gameLinkOrRoomCode")}
              value={gameUrl}
              onChange={(event) => setGameUrl(event.target.value)}
            />
            <button
              className="launch-submit"
              disabled={!gameUrl.trim()}
              type="submit"
              aria-label={t("openGameOrRoom")}
            >
              <Search size={20} aria-hidden="true" />
            </button>
          </div>
        </form>
        <MobileSearch
          ref={searchDialog}
          value={gameUrl}
          onChange={setGameUrl}
          onSubmit={submitSearch}
        >
          {searchQuery &&
            (searchResults.length ? (
              <ul className="search-results" aria-label={t("searchResults")}>
                {searchResults.map((game) => (
                  <li key={game.manifestId}>
                    <a
                      href={gameLaunchPath(game.manifestUrl)}
                      onClick={(event) => {
                        if (
                          event.button !== 0 ||
                          event.metaKey ||
                          event.ctrlKey ||
                          event.shiftKey ||
                          event.altKey
                        )
                          return;
                        event.preventDefault();
                        searchDialog.current?.close();
                        onNavigate(gameLaunchPath(game.manifestUrl));
                      }}
                    >
                      <GameIcon
                        src={game.icon}
                        className="search-result-icon"
                      />
                      <span>{localizeGameName(game, locale)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="search-empty" role="status">
                {t("noSearchResults")}
              </p>
            ))}
        </MobileSearch>
        <PlayerProfileMenu
          active={active}
          navigationKey={location}
          platformSession={platformSession}
          nickname={nickname}
          onNicknameChange={onNicknameChange}
        />
      </header>
      <main className="home" data-gamepad-view="home">
        <h1 className="sr-only">{t("playGamesTogether")}</h1>

        {!suppressGameShelves && (
          <div className="game-shelves" data-gamepad-library>
            <SiteBanners />
            {renderedFavoriteGames.length > 0 && (
              <GameShelf
                title={t("favorites")}
                kind="favorite"
                games={renderedFavoriteGames}
                activeGameId={
                  gameMenu?.kind === "favorite"
                    ? gameMenu.game.manifestId
                    : undefined
                }
                getItemClassName={(game) => {
                  const phase = favoriteGamePhases[game.manifestId];
                  return phase ? `shelf-game-${phase}` : "";
                }}
                onItemAnimationEnd={finishFavoriteAnimation}
                onSelect={(game) =>
                  onNavigate(gameLaunchPath(game.manifestUrl))
                }
                onOpenMenu={openGameMenu}
                onReorder={
                  Object.keys(favoriteGamePhases).length === 0
                    ? reorderFavoriteGames
                    : undefined
                }
                onDismissMenu={() => setGameMenuClosing(true)}
              />
            )}
            {renderedRecentGames.length > 0 && (
              <GameShelf
                title={t("recentlyPlayed")}
                kind="recent"
                games={renderedRecentGames}
                activeGameId={
                  gameMenu?.kind === "recent"
                    ? gameMenu.game.manifestId
                    : undefined
                }
                getItemClassName={(game) => {
                  const phase = recentGamePhases[game.manifestId];
                  return phase ? `shelf-game-${phase}` : "";
                }}
                onItemAnimationEnd={finishRecentAnimation}
                onSelect={(game) =>
                  onNavigate(gameLaunchPath(game.manifestUrl))
                }
                onOpenMenu={openGameMenu}
              />
            )}
            <GameLibrary
              state={gameLibrary}
              externalUrl={externalCollectionUrl}
              onDismissExternal={() => onNavigate("/", true)}
              onGamesAdded={onGamesAdded}
              activeKind={gameMenu?.kind}
              activeGameId={gameMenu?.game.manifestId}
              onSelect={(game) => onNavigate(gameLaunchPath(game.manifestUrl))}
              onOpenMenu={openGameMenu}
            />
          </div>
        )}
      </main>
      {error && (
        <ErrorToast message={error} onDismiss={() => setError(undefined)} />
      )}
      {gameMenu && (
        <GameMenu
          key={`${gameMenu.game.manifestId}:${gameMenu.kind}`}
          game={gameMenu.game}
          position={gameMenu.position}
          anchor={gameMenu.anchor}
          isFavorite={favoriteIds.has(gameMenu.game.manifestId)}
          canDelete={
            gameMenu.kind === "recent" ||
            (gameMenu.kind === "library" && !gameLibrary.storageError)
          }
          closeRequested={gameMenuClosing}
          onClose={() => {
            setGameMenuClosing(false);
            setGameMenu(undefined);
          }}
          onShowInfo={() => setGameInfo(gameMenu.game)}
          onToggleFavorite={() => toggleFavorite(gameMenu.game)}
          onDelete={() => {
            if (gameMenu.kind === "recent") {
              deleteRecent(gameMenu.game);
              return;
            }
            try {
              removeLibraryGame(gameMenu.game.manifestId);
            } catch {
              setError(t("librarySaveError"));
            }
          }}
        />
      )}
      {gameInfo && (
        <GameInfoPanel
          description={localizeGameDescription(gameInfo, locale)}
          icon={gameInfo.icon}
          isFavorite={favoriteIds.has(gameInfo.manifestId)}
          manifestUrl={gameInfo.manifestUrl}
          name={localizeGameName(gameInfo, locale)}
          url={gameInfo.url}
          onClose={() => setGameInfo(undefined)}
          onShowHelp={
            gameInfo.helpUrl ? () => setGameHelp(gameInfo) : undefined
          }
          onToggleFavorite={() => toggleFavorite(gameInfo)}
        />
      )}
      {gameHelp?.helpUrl && (
        <GameHelpDialog
          name={localizeGameName(gameHelp, locale)}
          url={gameHelp.helpUrl}
          onClose={() => setGameHelp(undefined)}
        />
      )}
      {launchChoice && (
        <LaunchChoiceDialog
          game={launchChoice}
          roomCode={launchChoiceRoomCode}
          onRoomCodeChange={setLaunchChoiceRoomCode}
          onClose={() => onNavigate("/", true)}
          onPlaySolo={() => {
            setLaunchChoice(undefined);
            launchGame(launchChoice, "solo");
          }}
          onCreateRoom={() => {
            launchGame(launchChoice, "room");
          }}
          onJoinRoom={(roomId) => {
            void joinRoomById(roomId);
          }}
        />
      )}
      {unsupportedGame && (
        <UnsupportedGameDialog
          error={unsupportedGame.error}
          url={unsupportedGame.url}
          onClose={() => setUnsupportedGame(undefined)}
        />
      )}
    </div>
  );
}

function message(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}
