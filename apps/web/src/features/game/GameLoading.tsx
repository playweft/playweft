import { useI18n } from "@/app/i18n";
import GameIcon from "./GameIcon";

export default function GameLoading({ name, icon }: { name: string; icon?: string }) {
  const { t } = useI18n();
  return (
    <div className="solo-loading" role="status" aria-label={t("loadingGame")}>
      <div className="solo-loading-game">
        <GameIcon src={icon} className="solo-loading-icon" />
        <strong>{name}</strong>
      </div>
      <div className="solo-loading-progress">
        <span className="loading-spinner" aria-hidden="true" />
      </div>
    </div>
  );
}
