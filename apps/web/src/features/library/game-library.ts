import {
  isStoredDiscoveredGame,
  type DiscoveredGame,
} from "@/features/game/game-manifest";
import { collectionUrl, uniqueGames } from "./game-list";

export const LIBRARY_STORAGE_KEY = "playweft:library:v1";
export const LIBRARY_CHANGE_EVENT = "playweft:library-change";
export const PRESET_GAMES_EVENT = "playweft:preset-games";
const MAX_ADDED_GAMES = 2048;
const MAX_HIDDEN_GAMES = 4096;

export interface StoredLibrary {
  addedGames: DiscoveredGame[];
  hiddenGameIds: string[];
}

export const emptyLibrary = (): StoredLibrary => ({
  addedGames: [],
  hiddenGameIds: [],
});

/** Only user additions and removals are persisted; preinstalled games stay remote. */
export function readLibrary(): StoredLibrary {
  const text = localStorage.getItem(LIBRARY_STORAGE_KEY);
  if (text === null) return emptyLibrary();
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid game library");
  const record = value as Record<string, unknown>;
  if (
    !Array.isArray(record.addedGames) ||
    !record.addedGames.every(isStoredDiscoveredGame) ||
    !Array.isArray(record.hiddenGameIds) ||
    !record.hiddenGameIds.every((id) => typeof id === "string")
  )
    throw new Error("Invalid game library");
  const addedGames = uniqueGames(record.addedGames);
  const hiddenGameIds = [
    ...new Set(record.hiddenGameIds.map((id) => collectionUrl(id))),
  ];
  if (
    addedGames.length > MAX_ADDED_GAMES ||
    hiddenGameIds.length > MAX_HIDDEN_GAMES
  )
    throw new Error("Game library is too large");
  return { addedGames, hiddenGameIds };
}

function updateLibrary(
  update: (library: StoredLibrary) => StoredLibrary,
): StoredLibrary {
  const next = update(readLibrary());
  if (
    next.addedGames.length > MAX_ADDED_GAMES ||
    next.hiddenGameIds.length > MAX_HIDDEN_GAMES
  )
    throw new Error("Game library is full");
  localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(LIBRARY_CHANGE_EVENT));
  return next;
}

export function addLibraryGames(games: DiscoveredGame[]): StoredLibrary {
  if (!games.every(isStoredDiscoveredGame))
    throw new Error("Invalid game metadata");
  return updateLibrary((library) => {
    const existing = new Set(library.addedGames.map((game) => game.manifestId));
    const selected = new Set(games.map((game) => game.manifestId));
    return {
      addedGames: [
        ...uniqueGames(games).filter((game) => !existing.has(game.manifestId)),
        ...library.addedGames,
      ],
      hiddenGameIds: library.hiddenGameIds.filter((id) => !selected.has(id)),
    };
  });
}

/** Removing either kind of entry must not reveal its preinstalled duplicate. */
export function removeLibraryGame(gameId: string): StoredLibrary {
  const id = collectionUrl(gameId);
  return updateLibrary((library) => ({
    addedGames: library.addedGames.filter((game) => game.manifestId !== id),
    hiddenGameIds: [...new Set([...library.hiddenGameIds, id])],
  }));
}

export function libraryGames(
  library: StoredLibrary,
  presetGames: DiscoveredGame[],
): DiscoveredGame[] {
  const hidden = new Set(library.hiddenGameIds);
  return uniqueGames(
    [...library.addedGames, ...presetGames].filter(
      (game) => !hidden.has(game.manifestId),
    ),
  );
}

export function restorePresetGames(
  presetGames: DiscoveredGame[],
): StoredLibrary {
  if (!presetGames.every(isStoredDiscoveredGame))
    throw new Error("Invalid game metadata");
  const presetIds = new Set(presetGames.map((game) => game.manifestId));
  const next = updateLibrary((library) => ({
    ...library,
    hiddenGameIds: library.hiddenGameIds.filter((id) => !presetIds.has(id)),
  }));
  window.dispatchEvent(
    new CustomEvent(PRESET_GAMES_EVENT, { detail: presetGames }),
  );
  return next;
}

/** A launch may refresh a stored addition but never creates entries or unhides games. */
export function refreshKnownLibraryGame(game: DiscoveredGame): void {
  try {
    const existing = readLibrary().addedGames.find(
      (entry) => entry.manifestId === game.manifestId,
    );
    if (!existing || JSON.stringify(existing) === JSON.stringify(game)) return;
    updateLibrary((library) => ({
      ...library,
      addedGames: library.addedGames.map((entry) =>
        entry.manifestId === game.manifestId ? game : entry,
      ),
    }));
  } catch {
    // Metadata persistence is optional and must not interrupt a running game.
  }
}
