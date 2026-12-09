import { useCallback, useEffect, useRef, type PointerEvent } from "react";
import { Smartphone } from "lucide-react";
import { useI18n } from "@/app/i18n";

const HOLD_DURATION_MS = 1000;

type HoldSource =
  | { pointerId: number }
  | { key: string }
  | { gamepad: { index: number; id: string } };

function readGamepads() {
  try {
    return Array.from(navigator.getGamepads?.() ?? []);
  } catch {
    return [];
  }
}

export default function SimulatedLandscapeButton({
  className,
  onEnable,
}: {
  className: string;
  onEnable(): void;
}) {
  const { t } = useI18n();
  const button = useRef<HTMLButtonElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const source = useRef<HoldSource | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);
  const latest = useRef(onEnable);
  latest.current = onEnable;

  const cancel = useCallback(() => {
    const previous = source.current;
    source.current = undefined;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    if (button.current) delete button.current.dataset.holding;
    if (progress.current) progress.current.style.transform = "scaleX(0)";
    if (
      previous &&
      "pointerId" in previous &&
      button.current?.hasPointerCapture(previous.pointerId)
    ) {
      button.current.releasePointerCapture(previous.pointerId);
    }
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") cancel();
    };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancel();
    };
  }, [cancel]);

  const start = (input: HoldSource) => {
    if (source.current || !button.current || !progress.current) return;
    source.current = input;
    button.current.dataset.holding = "true";
    progress.current.style.transform = "scaleX(0)";
    const startedAt = performance.now();
    const advance = (now: number) => {
      const current = source.current;
      if (
        !current ||
        !button.current?.isConnected ||
        document.visibilityState !== "visible"
      ) {
        cancel();
        return;
      }
      if ("gamepad" in current) {
        const pad = readGamepads()[current.gamepad.index];
        if (
          !pad?.connected ||
          pad.id !== current.gamepad.id ||
          !pad.buttons[0]?.pressed ||
          document.activeElement !== button.current ||
          !button.current.classList.contains("gamepad-focus")
        ) {
          cancel();
          return;
        }
      }
      const value = Math.min(1, (now - startedAt) / HOLD_DURATION_MS);
      if (progress.current)
        progress.current.style.transform = `scaleX(${value})`;
      if (value === 1) {
        frame.current = undefined;
        latest.current();
      } else {
        frame.current = requestAnimationFrame(advance);
      }
    };
    frame.current = requestAnimationFrame(advance);
  };

  const cancelPointer = (event: PointerEvent<HTMLButtonElement>) => {
    if (
      source.current &&
      "pointerId" in source.current &&
      source.current.pointerId === event.pointerId
    )
      cancel();
  };

  return (
    <button
      ref={button}
      className={`${className} landscape-hold-button`}
      type="button"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary || source.current) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        start({ pointerId: event.pointerId });
      }}
      onPointerMove={(event) => {
        if (
          !source.current ||
          !("pointerId" in source.current) ||
          source.current.pointerId !== event.pointerId
        )
          return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          cancel();
      }}
      onPointerUp={cancelPointer}
      onPointerCancel={cancelPointer}
      onLostPointerCapture={cancelPointer}
      onBlur={cancel}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Escape") cancel();
        if (event.key !== " " && event.key !== "Enter") return;
        event.preventDefault();
        if (!event.repeat) start({ key: event.key });
      }}
      onKeyUp={(event) => {
        if (
          source.current &&
          "key" in source.current &&
          source.current.key === event.key
        ) {
          event.preventDefault();
          cancel();
        }
      }}
      onClick={(event) => {
        event.preventDefault();
        // Controller navigation emits click on confirm-down. Track the physical
        // button until release; ordinary and synthesized clicks never confirm.
        if (!event.currentTarget.classList.contains("gamepad-focus")) return;
        const pad = readGamepads().find(
          (pad) =>
            pad?.connected &&
            pad.mapping === "standard" &&
            pad.buttons[0]?.pressed,
        );
        if (pad) start({ gamepad: { index: pad.index, id: pad.id } });
      }}
    >
      <span
        ref={progress}
        className="landscape-hold-progress"
        aria-hidden="true"
      />
      <span className="landscape-hold-content">
        <Smartphone
          className="landscape-mode-icon"
          size={20}
          aria-hidden="true"
        />
        <span>{t("holdToSimulateLandscape")}</span>
      </span>
    </button>
  );
}
