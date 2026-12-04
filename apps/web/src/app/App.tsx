import { useCallback, useEffect, useRef, useState } from "react";
import {
  getPlatformSession,
  type PlatformSessionStatus,
} from "@/platform/platform-api";
import EntryOverlay from "@/components/EntryOverlay";
import Home from "@/features/home/Home";
import { refreshKnownLibraryGame } from "@/features/library/game-library";
import { collectionFromLocation } from "@/features/library/game-list";
import InviteNicknameDialog from "@/features/account/InviteNicknameDialog";
import type { RoomPresence } from "@playweft/game-protocol";
import RoomHost from "@/features/room/RoomHost";
import SoloHost from "@/features/game/SoloHost";
import UpdateToast from "@/components/UpdateToast";
import Toast from "@/components/Toast";
import {
  soloGameLaunchPath,
  isSoloGameLocation,
  roomReturnPath,
  gameModeFromExternalLaunch,
  gameUrlFromExternalLaunch,
} from "@/features/game/game-launch-link";
import { gameLaunchMode } from "@/features/game/game-launch-mode";
import { saveRecentGame } from "@/features/library/recent-games";
import type { DiscoveredGame as RecentGame } from "@/features/game/game-manifest";
import { useI18n } from "@/app/i18n";
import {
  generateRandomPlayerNickname,
  persistAccountPlayerNickname,
  persistGuestPlayerNickname,
  readAccountPlayerNickname,
  readGuestPlayerNickname,
} from "@/features/account/player-profile";
import { prepareGameOrientation } from "@/features/game/use-game-viewport";
import { usePwaUpdate } from "@/app/use-pwa-update";

const SOLO_EXIT_DURATION_MS = 160;

export default function App() {
  const { t } = useI18n();
  const pwaUpdate = usePwaUpdate();
  const [location, setLocation] = useState(readAppLocation);
  const [entryStatus, setEntryStatus] = useState<string>();
  const [notice, setNotice] = useState<{ count: number; key: number }>();
  const dismissNotice = useCallback(() => setNotice(undefined), []);
  const [soloGame, setSoloGame] = useState<RecentGame>();
  const [embeddedEntryRoomId, setEmbeddedEntryRoomId] = useState<string>();
  const [embeddedRoomId, setEmbeddedRoomId] = useState<string>();
  const [soloClosing, setSoloClosing] = useState(false);
  // The local guest nickname is available synchronously for the home UI. It
  // is not, by itself, permission to join a room: RoomHost waits for the
  // platform identity bootstrap below before mutating room membership.
  const [temporaryNickname] = useState(generateRandomPlayerNickname);
  const [nickname, setNickname] = useState(
    () => readGuestPlayerNickname() || temporaryNickname,
  );
  const [nicknameRoomId, setNicknameRoomId] = useState<string>();
  const [identityReady, setIdentityReady] = useState(false);
  const [platformSession, setPlatformSession] =
    useState<PlatformSessionStatus>();
  const identityRef = useRef<{
    nickname: string;
    accountKey?: string;
    hasNickname: boolean;
  }>(undefined);
  const identityWaiters = useRef<Array<(nickname: string) => void>>([]);
  const accountKeyRef = useRef<string | undefined>(undefined);
  const entryGeneration = useRef(0);
  const handledExternalGameUrl = useRef<string | undefined>(undefined);
  const soloGameRef = useRef<RecentGame | undefined>(undefined);
  const soloExitTimer = useRef<number | undefined>(undefined);
  const path = new URL(location, window.location.origin).pathname;
  const externalCollectionUrl = collectionFromLocation(location);
  const externalGameUrl = gameUrlFromExternalLaunch(location);
  const externalGameMode = gameModeFromExternalLaunch(location);
  const roomId = /^\/r\/([a-zA-Z0-9_-]{1,128})$/.exec(path)?.[1];
  // soloGame caches a discovered Manifest; the URL decides which view is active.
  const activeSoloGame =
    soloGame &&
    (isSoloGameLocation(soloGame, location) ||
      (embeddedRoomId !== undefined && path === `/r/${embeddedRoomId}`))
      ? soloGame
      : undefined;
  const visibleSoloGame = soloClosing ? soloGame : activeSoloGame;
  soloGameRef.current = activeSoloGame;
  const showRoom = Boolean(roomId && !visibleSoloGame);
  const homeVisible = !showRoom && !visibleSoloGame;
  const homeLocation = !roomId && !externalGameUrl && !visibleSoloGame;
  // Retain a shown library for this page session; cold game links skip it.
  const [hasShownHome, setHasShownHome] = useState(homeLocation);
  const showGameShelves = hasShownHome || homeLocation;
  const homeVisibleRef = useRef(homeVisible);
  homeVisibleRef.current = homeVisible;
  const homeScroll = useRef({ left: 0, top: 0 });
  const captureHomeScroll = useCallback(() => {
    if (homeVisibleRef.current) {
      homeScroll.current = { left: window.scrollX, top: window.scrollY };
    }
  }, []);

  useEffect(() => {
    if (homeLocation) setHasShownHome(true);
  }, [homeLocation]);

  useEffect(() => {
    // Restore after a departing game's viewport effects have released their scroll lock.
    if (showRoom) window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    else if (homeVisible && showGameShelves)
      window.scrollTo({ ...homeScroll.current, behavior: "instant" });
  }, [homeVisible, showRoom, showGameShelves]);

  const retireSoloGame = useCallback((onComplete?: () => void) => {
    window.clearTimeout(soloExitTimer.current);
    const finish = () => {
      soloExitTimer.current = undefined;
      setSoloGame(undefined);
      setSoloClosing(false);
      onComplete?.();
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    setSoloClosing(true);
    soloExitTimer.current = window.setTimeout(finish, SOLO_EXIT_DURATION_MS);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      captureHomeScroll();
      window.clearTimeout(soloExitTimer.current);
      soloExitTimer.current = undefined;
      setSoloClosing(false);
      entryGeneration.current += 1;
      handledExternalGameUrl.current = undefined;
      setEntryStatus(undefined);
      setNicknameRoomId(undefined);
      const nextLocation = readAppLocation();
      setLocation(nextLocation);
      if (
        !soloGameRef.current ||
        isSoloGameLocation(soloGameRef.current, nextLocation)
      )
        return;
      retireSoloGame();
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.clearTimeout(soloExitTimer.current);
    };
  }, [retireSoloGame, captureHomeScroll]);

  useEffect(() => {
    let cancelled = false;
    const resolveIdentity = (nextNickname: string, accountKey?: string) => {
      identityRef.current = {
        nickname: nextNickname || temporaryNickname,
        hasNickname: Boolean(nextNickname),
        ...(accountKey ? { accountKey } : {}),
      };
      setNickname(identityRef.current.nickname);
      setIdentityReady(true);
      const waiters = identityWaiters.current.splice(0);
      for (const resolve of waiters) resolve(identityRef.current.nickname);
    };
    void getPlatformSession()
      .then((session) => {
        if (cancelled) return;
        setPlatformSession(session);
        if (session.provider !== "guest" && session.accountKey) {
          const nextNickname = readAccountPlayerNickname(
            session.accountKey,
            session.name || session.accountName,
          );
          accountKeyRef.current = session.accountKey;
          resolveIdentity(nextNickname, session.accountKey);
          return;
        }
        accountKeyRef.current = undefined;
        resolveIdentity(readGuestPlayerNickname());
      })
      .catch(() => {
        if (cancelled) return;
        accountKeyRef.current = undefined;
        resolveIdentity(readGuestPlayerNickname());
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const waitForIdentity = useCallback((): Promise<string> => {
    if (identityRef.current)
      return Promise.resolve(identityRef.current.nickname);
    return new Promise((resolve) => identityWaiters.current.push(resolve));
  }, []);

  const navigate = useCallback(
    (
      nextPath: string,
      replace = false,
      state: Record<string, unknown> = {},
    ) => {
      captureHomeScroll();
      entryGeneration.current += 1;
      handledExternalGameUrl.current = undefined;
      setEntryStatus(undefined);
      setNicknameRoomId(undefined);
      window.clearTimeout(soloExitTimer.current);
      setSoloClosing(false);
      if (replace) window.history.replaceState(state, "", nextPath);
      else window.history.pushState(state, "", nextPath);
      setLocation(readAppLocation());
    },
    [captureHomeScroll],
  );
  const changeEmbeddedRoom = useCallback(
    (roomId?: string) => {
      setEmbeddedRoomId(roomId);
      const game = soloGameRef.current;
      if (roomId) {
        navigate(
          `/r/${roomId}`,
          true,
          game && readAppLocation() !== `/r/${roomId}`
            ? {
                roomReturn: {
                  roomId,
                  manifestUrl: game.manifestUrl,
                  soloModeOverride: gameLaunchMode(game) === "choose",
                },
              }
            : (window.history.state ?? {}),
        );
      } else if (game) navigate(soloGameLaunchPath(game), true);
    },
    [navigate],
  );
  const openSoloGame = useCallback(
    (game: RecentGame) => {
      void prepareGameOrientation(game.orientation);
      const nextPath = soloGameLaunchPath(game);
      if (!isSoloGameLocation(game, readAppLocation())) {
        navigate(
          nextPath,
          Boolean(gameUrlFromExternalLaunch(readAppLocation())),
        );
      }
      window.clearTimeout(soloExitTimer.current);
      setSoloClosing(false);
      setEmbeddedEntryRoomId(undefined);
      setEmbeddedRoomId(undefined);
      setSoloGame(game);
    },
    [navigate],
  );
  const claimExternalGameUrl = useCallback((url: string) => {
    if (handledExternalGameUrl.current === url) return false;
    handledExternalGameUrl.current = url;
    return true;
  }, []);
  const changeNickname = useCallback((value: string) => {
    const accountKey = accountKeyRef.current;
    const savedNickname = accountKey
      ? persistAccountPlayerNickname(accountKey, value)
      : persistGuestPlayerNickname(value);
    if (identityRef.current) {
      identityRef.current.nickname = savedNickname;
      identityRef.current.hasNickname = true;
    }
    setNickname(savedNickname);
    setNicknameRoomId(undefined);
  }, []);

  // A phase is reported only after membership is confirmed, in either lobby UI.
  const onInviteRoomPhase = useCallback(
    (id: string, phase?: RoomPresence["phase"]) => {
      const currentRoomId = /^\/r\/([a-zA-Z0-9_-]{1,128})$/.exec(
        window.location.pathname,
      )?.[1];
      if (id !== currentRoomId || window.history.state?.createdRoomId === id)
        return;
      const identity = identityRef.current;
      if (!identity || identity.hasNickname) return;
      if (phase === "playing") changeNickname(identity.nickname);
      else setNicknameRoomId(phase === "lobby" ? id : undefined);
    },
    [changeNickname],
  );
  const nicknameEntryGeneration = entryGeneration.current;
  const nicknamePrompt = nicknameRoomId && nicknameRoomId === roomId && (
    <InviteNicknameDialog
      key={`nickname:${nicknameRoomId}`}
      nickname={nickname}
      onComplete={(value) => {
        if (
          identityRef.current?.hasNickname ||
          entryGeneration.current !== nicknameEntryGeneration ||
          readAppLocation() !== location
        )
          return;
        changeNickname(value);
      }}
    />
  );

  useEffect(() => {
    if (roomId) setEntryStatus(undefined);
  }, [roomId]);

  useEffect(() => {
    if (!externalGameUrl) handledExternalGameUrl.current = undefined;
  }, [externalGameUrl]);

  const beginEntry = useCallback(() => {
    const generation = ++entryGeneration.current;
    setEntryStatus(t("creatingRoom"));
    return () => entryGeneration.current !== generation;
  }, [t]);

  const cancelEntry = useCallback(() => {
    entryGeneration.current += 1;
    setEntryStatus(undefined);
    setSoloGame(undefined);
    navigate("/", true);
  }, [navigate]);

  const overlayStatus = entryStatus;
  const showUpdateToast =
    pwaUpdate.updateAvailable &&
    pwaUpdate.loadPolicy === "update-prompt" &&
    path === "/" &&
    !externalGameUrl &&
    !visibleSoloGame &&
    !overlayStatus;

  return (
    <>
      <div
        hidden={showRoom}
        aria-hidden={!homeVisible ? true : undefined}
        inert={!homeVisible ? true : undefined}
      >
        <Home
          location={location}
          active={homeVisible}
          externalGameUrl={visibleSoloGame ? undefined : externalGameUrl}
          externalGameMode={externalGameMode}
          externalCollectionUrl={externalCollectionUrl}
          suppressGameShelves={!showGameShelves}
          platformSession={platformSession}
          nickname={nickname}
          waitForIdentity={waitForIdentity}
          onNavigate={navigate}
          onBeginEntry={beginEntry}
          onEntryStatus={setEntryStatus}
          onPlaySolo={openSoloGame}
          onGamesAdded={(count) =>
            setNotice((current) => ({ count, key: (current?.key ?? 0) + 1 }))
          }
          onClaimExternalGameUrl={claimExternalGameUrl}
          onNicknameChange={changeNickname}
        />
      </div>
      {showRoom && roomId && (
        <RoomHost
          key={roomId}
          identityReady={identityReady}
          platformSession={platformSession}
          nickname={nickname}
          roomId={roomId}
          onBack={() =>
            navigate(roomReturnPath(roomId, window.history.state), true)
          }
          onGameDiscovered={(game) => {
            saveRecentGame(game);
            refreshKnownLibraryGame(game);
            if (game.embeddedLobby) {
              setSoloGame(game);
              setEmbeddedRoomId(roomId);
              setEmbeddedEntryRoomId(roomId);
            }
          }}
          onNicknameChange={changeNickname}
          onInviteRoomPhase={onInviteRoomPhase}
        />
      )}
      {visibleSoloGame && (
        <SoloHost
          closing={soloClosing}
          key={visibleSoloGame.manifestUrl}
          game={visibleSoloGame}
          waitForIdentity={waitForIdentity}
          onRoomChange={changeEmbeddedRoom}
          initialRoomId={embeddedEntryRoomId}
          onInviteRoomPhase={
            embeddedEntryRoomId ? onInviteRoomPhase : undefined
          }
          nickname={nickname}
          platformSession={platformSession}
          onNicknameChange={changeNickname}
          onBack={() => retireSoloGame(() => navigate("/", true))}
        />
      )}
      {nicknamePrompt}
      {overlayStatus && (
        <EntryOverlay status={overlayStatus} onCancel={cancelEntry} />
      )}
      {notice && (
        <Toast
          key={notice.key}
          message={t("gamesAdded", {
            count: notice.count,
            suffix: notice.count === 1 ? "" : "s",
          })}
          onDismiss={dismissNotice}
        />
      )}
      {showUpdateToast && (
        <UpdateToast
          updating={pwaUpdate.updating}
          onRefresh={() => void pwaUpdate.applyUpdate()}
          onDismiss={pwaUpdate.dismissUpdate}
        />
      )}
    </>
  );
}

function readAppLocation(): string {
  return `${window.location.pathname}${window.location.search}`;
}
