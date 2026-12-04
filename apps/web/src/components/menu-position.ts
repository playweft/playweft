import type { CSSProperties } from "react";

export interface MenuPosition {
  left: number;
  top: number;
}

const MENU_GUTTER = 12;

/** Keep button menus anchored; coordinate menus belong to their source content. */
export function watchMenuPosition(
  menu: HTMLElement,
  {
    anchor,
    position,
    anchorHoverGuard = false,
    onPosition,
    onClose,
  }: {
    anchor?: HTMLElement;
    position?: MenuPosition;
    anchorHoverGuard?: boolean;
    onPosition(position: CSSProperties, guard?: CSSProperties): void;
    onClose(): void;
  },
): () => void {
  let frame: number | undefined;
  let disposed = false;
  let dismissed = false;
  const close = () => {
    if (disposed || dismissed) return;
    dismissed = true;
    onClose();
  };
  const update = () => {
    frame = undefined;
    if (disposed || dismissed) return;
    const rect = anchor?.getBoundingClientRect();
    if (
      anchor &&
      (!anchor.isConnected ||
        !rect ||
        rect.width <= 0 ||
        rect.height <= 0 ||
        rect.bottom <= 0 ||
        rect.right <= 0 ||
        rect.top >= window.innerHeight ||
        rect.left >= window.innerWidth)
    ) {
      close();
      return;
    }
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const maxLeft = window.innerWidth - width - MENU_GUTTER;
    const maxTop = window.innerHeight - height - MENU_GUTTER;
    if (position) {
      const left = clamp(position.left, MENU_GUTTER, maxLeft);
      const top = clamp(position.top, MENU_GUTTER, maxTop);
      onPosition({
        left,
        top,
        transformOrigin: `${clamp(position.left - left, MENU_GUTTER, width - MENU_GUTTER)}px ${clamp(position.top - top, MENU_GUTTER, height - MENU_GUTTER)}px`,
      });
    } else if (rect) {
      const preferredTop = rect.bottom + 8;
      const flippedTop = rect.top - height - 8;
      const opensAbove = preferredTop > maxTop && flippedTop >= MENU_GUTTER;
      const left = clamp(rect.right - width, MENU_GUTTER, maxLeft);
      const top = clamp(
        opensAbove ? flippedTop : preferredTop,
        MENU_GUTTER,
        maxTop,
      );
      onPosition(
        {
          left,
          top,
          transformOrigin: `${clamp(rect.left + rect.width / 2 - left, MENU_GUTTER, width - MENU_GUTTER)}px ${opensAbove ? "bottom" : "top"}`,
        },
        anchorHoverGuard
          ? {
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            }
          : undefined,
      );
    }
  };
  const scheduleUpdate = () => {
    if (!disposed && !dismissed && frame === undefined)
      frame = window.requestAnimationFrame(update);
  };
  const onScroll = (event: Event) => {
    const target = event.target;
    // Scroll events are captured even from unrelated carousels and the menu itself.
    const related =
      target === document ||
      target === window ||
      (target instanceof Element &&
        target !== anchor &&
        Boolean(anchor && target.contains(anchor)));
    if (!related) return;
    if (position) close();
    else scheduleUpdate();
  };

  update();
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", scheduleUpdate);
  // Account for changed menu contents and ancestor layout, not just viewport size.
  const resize =
    typeof ResizeObserver === "undefined"
      ? undefined
      : new ResizeObserver(scheduleUpdate);
  resize?.observe(menu);
  for (let node = anchor; node; node = node.parentElement ?? undefined)
    resize?.observe(node);
  const visibility =
    anchor && typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
          if (entries.some((entry) => !entry.isIntersecting)) close();
        })
      : undefined;
  if (anchor) visibility?.observe(anchor);
  return () => {
    disposed = true;
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", scheduleUpdate);
    resize?.disconnect();
    visibility?.disconnect();
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}
