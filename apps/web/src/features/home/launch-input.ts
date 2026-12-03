import { collectionFromLocation } from "@/features/library/game-list";
import { gameUrlFromExternalLaunch } from "@/features/game/game-launch-link";
import { roomIdFromInput } from "@/features/room/room-code";

type LaunchInput =
  | { kind: "room"; roomId: string }
  | { kind: "collection-link"; path: string }
  | { kind: "game-link"; path: string }
  | { kind: "game-source"; url: string }
  | { kind: "search"; query: string };

export function parseLaunchInput(
  value: string,
  origin = window.location.origin,
): LaunchInput {
  const input = value.trim();
  const roomId = roomIdFromInput(input);
  if (roomId) return { kind: "room", roomId };

  try {
    const url = new URL(input);
    if (url.origin === origin) {
      if (collectionFromLocation(url.href, origin) !== undefined)
        return { kind: "collection-link", path: `${url.pathname}${url.search}` };
      const roomPath = /^\/r\/([^/]+)\/?$/.exec(url.pathname);
      const linkedRoomId = roomPath && roomIdFromInput(roomPath[1]);
      if (linkedRoomId) return { kind: "room", roomId: linkedRoomId };
      if (gameUrlFromExternalLaunch(url.href)) {
        return { kind: "game-link", path: `${url.pathname}${url.search}` };
      }
    }
    return { kind: "game-source", url: input };
  } catch {
    // Explicit URL schemes still use the source validation/error path.
    if (/^[a-z][a-z\d+.-]*:/i.test(input))
      return { kind: "game-source", url: input };
  }
  return { kind: "search", query: input };
}
