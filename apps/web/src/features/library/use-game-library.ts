import { useCallback, useEffect, useRef, useState } from "react";
import { siteConfig } from "@/app/site-config";
import { useI18n } from "@/app/i18n";
import type { DiscoveredGame } from "@/features/game/game-manifest";
import { loadGameSources } from "./game-list";
import {
  emptyLibrary,
  libraryGames,
  LIBRARY_CHANGE_EVENT,
  LIBRARY_STORAGE_KEY,
  PRESET_GAMES_EVENT,
  readLibrary,
} from "./game-library";

export function useGameLibrary(enabled = true) {
  const { t } = useI18n();
  const [initial] = useState(() => {
    try {
      return { library: readLibrary() };
    } catch {
      return { library: emptyLibrary(), error: true };
    }
  });
  const [library, setLibrary] = useState(initial.library);
  const [presetGames, setPresetGames] = useState<DiscoveredGame[]>([]);
  const [storageError, setStorageError] = useState(
    initial.error ? t("libraryReadError") : undefined,
  );
  const [loadError, setLoadError] = useState<string>();
  const [loading, setLoading] = useState(enabled);
  const [revision, setRevision] = useState(0);
  const latest = useRef(t);
  latest.current = t;
  const request = useRef<AbortController | undefined>(undefined);
  const read = useCallback(() => {
    try {
      setLibrary(readLibrary());
      setStorageError(undefined);
    } catch {
      setStorageError(latest.current("libraryReadError"));
    }
  }, []);
  useEffect(() => {
    const storage = (event: StorageEvent) => {
      if (event.key === LIBRARY_STORAGE_KEY || event.key === null) read();
    };
    const presets = (event: Event) => {
      request.current?.abort();
      setPresetGames((event as CustomEvent<DiscoveredGame[]>).detail);
      setLoadError(undefined);
      setLoading(false);
    };
    window.addEventListener(LIBRARY_CHANGE_EVENT, read);
    window.addEventListener("storage", storage);
    window.addEventListener(PRESET_GAMES_EVENT, presets);
    return () => {
      window.removeEventListener(LIBRARY_CHANGE_EVENT, read);
      window.removeEventListener("storage", storage);
      window.removeEventListener(PRESET_GAMES_EVENT, presets);
    };
  }, [read]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setLoadError(undefined);
    void loadGameSources(siteConfig.featuredGames, {
      signal: controller.signal,
      onUpdate: setPresetGames,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setPresetGames(result.games);
        if (result.failures.length)
          setLoadError(latest.current("libraryLoadError"));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLoadError(latest.current("libraryLoadError"));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      setLoading(false);
    };
  }, [enabled, revision]);
  const retry = useCallback(() => {
    read();
    setRevision((value) => value + 1);
  }, [read]);
  return {
    library,
    games: libraryGames(library, presetGames),
    loading,
    error: storageError ?? loadError,
    storageError,
    retry,
  };
}
