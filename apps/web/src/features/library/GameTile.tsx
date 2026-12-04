import type { DiscoveredGame } from "@/features/game/game-manifest";
import { localizeGameName, useI18n } from "@/app/i18n";
import GameIcon from "@/features/game/GameIcon";

/** Shared artwork and name for game cards and non-interactive previews. */
export default function GameTile({ game }: { game: DiscoveredGame }) {
  const { locale } = useI18n();
  const name = localizeGameName(game, locale);
  return (
    <>
      <GameIcon src={game.icon} className="shelf-art" />
      <span className="shelf-game-name" title={name}>
        {name}
      </span>
    </>
  );
}
