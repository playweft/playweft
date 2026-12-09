import { Maximize2, MoreHorizontal } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useI18n } from "@/app/i18n";
import type { LandscapeCompatibilityRotation } from "@/features/game/use-game-viewport";
import SimulatedLandscapeButton from "./SimulatedLandscapeButton";

export default function GameViewport({
  children,
  infoExpanded,
  onOpenInfo,
  orientationAction,
  onEnterPreferredOrientation,
  onEnableLandscapeCompatibility,
  landscapeCompatibilityRotation,
  showOptions = true,
}: {
  children: ReactNode;
  infoExpanded: boolean;
  onOpenInfo(): void;
  orientationAction?: "enter" | "restore" | "wechat";
  onEnterPreferredOrientation?(): void;
  onEnableLandscapeCompatibility?(): void;
  landscapeCompatibilityRotation?: LandscapeCompatibilityRotation;
  showOptions?: boolean;
}) {
  const { t } = useI18n();
  const stageStyle = landscapeCompatibilityRotation
    ? ({
        "--game-viewport-rotation": landscapeCompatibilityRotation,
      } as CSSProperties)
    : undefined;

  return (
    <>
      <div
        className={`game-viewport-stage${landscapeCompatibilityRotation ? " game-viewport-stage-landscape-compatibility" : ""}`}
        data-gamepad-view="game"
        style={stageStyle}
      >
        {children}
        {showOptions && orientationAction !== "wechat" && (
          <button
            className="platform-menu-button"
            type="button"
            aria-label={t("gameInformation")}
            aria-expanded={infoExpanded}
            onClick={onOpenInfo}
          >
            <MoreHorizontal aria-hidden="true" size={24} />
          </button>
        )}
      </div>
      {orientationAction === "wechat" ? (
        <div
          className="game-orientation-gate game-orientation-wechat"
          role="alert"
        >
          <div className="wechat-browser-guidance">
            <svg
              aria-hidden="true"
              className="wechat-browser-guidance-arrow"
              viewBox="0 0 100 100"
            >
              <path d="M10 86C52 86 76 64 84 10" />
              <path d="m68 20 16-10 11 15" />
            </svg>
            <p>
              <span>{t("openWeChatMenu")}</span>
              <span>{t("chooseOpenInBrowser")}</span>
            </p>
          </div>
          {onEnableLandscapeCompatibility && (
            <SimulatedLandscapeButton
              className="game-orientation-enter"
              onEnable={onEnableLandscapeCompatibility}
            />
          )}
        </div>
      ) : (
        orientationAction &&
        onEnterPreferredOrientation && (
          <div className="game-orientation-gate">
            <div className="game-orientation-actions">
              <button
                className="game-orientation-enter"
                type="button"
                onClick={onEnterPreferredOrientation}
              >
                <Maximize2 aria-hidden="true" />
                <span>
                  {t(
                    orientationAction === "restore"
                      ? "restoreLandscapeGame"
                      : "enterFullscreenGame",
                  )}
                </span>
              </button>
              {onEnableLandscapeCompatibility && (
                <SimulatedLandscapeButton
                  className="dialog-action"
                  onEnable={onEnableLandscapeCompatibility}
                />
              )}
            </div>
          </div>
        )
      )}
    </>
  );
}
