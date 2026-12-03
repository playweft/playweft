import {
  loadGameManifest,
  type DiscoveredGame,
} from "@/features/game/game-manifest";
import { readAppLoadPolicy } from "@/app/app-load-policy";

const MAX_LIST_DEPTH = 4;
const MAX_REMOTE_LISTS = 16;
const MAX_GAMES = 512;
const MAX_REMOTE_LIST_BYTES = 256 * 1024;
const CACHE_NAME = "playweft:featured-lists:v1";
const CACHED_AT_HEADER = "X-Playweft-Cached-At";
const BASE_URL_HEADER = "X-Playweft-List-Url";

export interface GameListResult {
  games: DiscoveredGame[];
  failures: string[];
}

/** List URLs ignore fragments and preserve significant query parameters. */
export function collectionUrl(value: string, base?: string): string {
  const url = new URL(value.trim(), base);
  if (
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )) ||
    url.username ||
    url.password
  )
    throw new Error("Use an HTTPS URL without credentials");
  url.hash = "";
  return url.href;
}

export function collectionFromLocation(
  location: string,
  origin = window.location.origin,
): string | undefined {
  const url = new URL(location, origin);
  return url.origin === origin &&
    url.pathname === "/" &&
    url.searchParams.has("collection")
    ? url.searchParams.get("collection")!
    : undefined;
}

/** Resolve each source into a stable slot, regardless of network completion order. */
export async function loadGameSources(
  sources: unknown[],
  options: {
    signal?: AbortSignal;
    onUpdate?(games: DiscoveredGame[]): void;
  } = {},
): Promise<GameListResult> {
  const failures: string[] = [];
  const lists = new Map<
    string,
    Promise<{ sources: unknown[]; baseUrl: string }>
  >();
  const manifests = new Map<string, Promise<DiscoveredGame>>();
  const signal = options.signal;
  const deadline = Date.now() + 30_000;
  let running = 0;
  const waiting: Array<() => void> = [];
  const game = (url: string) => {
    let promise = manifests.get(url);
    if (!promise) {
      if (manifests.size >= MAX_GAMES)
        throw new Error("Too many games in collection");
      promise = (async () => {
        if (running >= 8)
          await new Promise<void>((resolve) => waiting.push(resolve));
        running++;
        try {
          signal?.throwIfAborted();
          if (Date.now() > deadline)
            throw new Error("Collection loading timed out");
          return (await loadGameManifest(url)).game;
        } finally {
          running--;
          waiting.shift()?.();
        }
      })();
      manifests.set(url, promise);
    }
    return promise;
  };
  const resolve = async (
    entries: unknown[],
    baseUrl: string,
    ancestors: Set<string>,
    depth: number,
    onUpdate: (games: DiscoveredGame[]) => void,
  ): Promise<DiscoveredGame[]> => {
    if (entries.length > MAX_GAMES)
      throw new Error("Too many collection entries");
    const groups: DiscoveredGame[][] = entries.map(() => []);
    await Promise.all(
      entries.map(async (entry, index) => {
        let description = baseUrl;
        try {
          signal?.throwIfAborted();
          if (!entry || typeof entry !== "object" || Array.isArray(entry))
            throw new Error("Invalid collection entry");
          const source = entry as Record<string, unknown>;
          const hasGame = typeof source.manifestUrl === "string";
          const hasList = typeof source.listUrl === "string";
          if (hasGame === hasList)
            throw new Error("Specify either manifestUrl or listUrl");
          const url = collectionUrl(
            (hasGame ? source.manifestUrl : source.listUrl) as string,
            baseUrl,
          );
          description = url;
          const update = (games: DiscoveredGame[]) => {
            if (signal?.aborted) return;
            groups[index] = games;
            onUpdate(uniqueGames(groups.flat()));
          };
          if (hasGame) update([await game(url)]);
          else {
            if (ancestors.has(url))
              throw new Error("Circular collection reference");
            if (depth >= MAX_LIST_DEPTH)
              throw new Error("Collection nesting is too deep");
            let list = lists.get(url);
            if (!list) {
              if (lists.size >= MAX_REMOTE_LISTS)
                throw new Error("Too many nested collections");
              list = fetchList(url, signal);
              lists.set(url, list);
            }
            const nested = await list;
            await resolve(
              nested.sources,
              nested.baseUrl,
              new Set([...ancestors, url]),
              depth + 1,
              update,
            );
          }
        } catch (reason) {
          if (!signal?.aborted)
            failures.push(
              `${description}: ${reason instanceof Error ? reason.message : String(reason)}`,
            );
        }
      }),
    );
    return groups.flat();
  };
  const games = await resolve(
    sources,
    new URL("/", window.location.href).href,
    new Set(),
    0,
    (games) => options.onUpdate?.(games),
  );
  signal?.throwIfAborted();
  return { games: uniqueGames(games), failures };
}

async function fetchList(
  url: string,
  signal?: AbortSignal,
): Promise<{ sources: unknown[]; baseUrl: string }> {
  const policy = readAppLoadPolicy();
  const readCached = async () => {
    if (typeof caches === "undefined") return undefined;
    try {
      const response = await (await caches.open(CACHE_NAME)).match(url);
      if (response)
        return {
          sources: parseList(await response.text()),
          baseUrl: collectionUrl(response.headers.get(BASE_URL_HEADER) ?? url),
        };
    } catch {
      /* A missing or invalid cache entry is not a usable list. */
    }
    return undefined;
  };
  if (policy === "local-only") {
    const cached = await readCached();
    if (!cached) throw new Error("Collection is not stored locally");
    return cached;
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = window.setTimeout(abort, 8000);
  try {
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (reason) {
      if (policy !== "cache-disabled" && !signal?.aborted) {
        const cached = await readCached();
        if (cached) return cached;
      }
      throw reason;
    }
    if (!response.ok)
      throw new Error(`Collection request failed (${response.status})`);
    const text = await response.text();
    const sources = parseList(text);
    const baseUrl = collectionUrl(response.url || url);
    if (
      policy !== "cache-disabled" &&
      typeof caches !== "undefined" &&
      !signal?.aborted
    ) {
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(
          url,
          new Response(text, {
            headers: {
              "Content-Type": "application/json",
              [CACHED_AT_HEADER]: String(Date.now()),
              [BASE_URL_HEADER]: baseUrl,
            },
          }),
        );
        const entries = await cache.keys();
        if (entries.length > MAX_REMOTE_LISTS) {
          const ages = await Promise.all(
            entries.map(async (request) => ({
              request,
              age:
                Number(
                  (await cache.match(request))?.headers.get(CACHED_AT_HEADER),
                ) || 0,
            })),
          );
          ages.sort((a, b) => a.age - b.age);
          await Promise.all(
            ages
              .slice(0, ages.length - MAX_REMOTE_LISTS)
              .map((entry) => cache.delete(entry.request)),
          );
        }
      } catch {
        /* Browser HTTP caching and game launch remain independent of this optional cache. */
      }
    }
    return { sources, baseUrl };
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

function parseList(text: string): unknown[] {
  if (new TextEncoder().encode(text).byteLength > MAX_REMOTE_LIST_BYTES)
    throw new Error("Collection exceeds 256 KiB");
  const sources: unknown = JSON.parse(text);
  if (!Array.isArray(sources))
    throw new Error("Collection must be a JSON array");
  return sources;
}

export function uniqueGames(games: DiscoveredGame[]): DiscoveredGame[] {
  const seen = new Set<string>();
  return games.filter((game) => {
    if (seen.has(game.manifestId)) return false;
    seen.add(game.manifestId);
    return true;
  });
}
