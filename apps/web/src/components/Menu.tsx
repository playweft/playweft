import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/app/i18n";
import { watchMenuPosition, type MenuPosition } from "./menu-position";
export type { MenuPosition } from "./menu-position";

interface MenuProps {
  ariaLabel: string;
  children: ReactNode | ((close: MenuClose) => ReactNode);
  anchor?: HTMLElement;
  anchorHoverGuard?: boolean;
  autoFocus?: boolean;
  backdropClassName?: string;
  className?: string;
  position?: MenuPosition;
  role?: "dialog" | "menu";
  style?: CSSProperties;
  onMouseEnter?: MouseEventHandler<HTMLDivElement>;
  onMouseLeave?: MouseEventHandler<HTMLDivElement>;
  onClose(): void;
}

export type MenuClose = (afterClose?: () => void) => void;

export interface MenuHandle {
  close: MenuClose;
}

const Menu = forwardRef<MenuHandle, MenuProps>(function Menu(
  {
    ariaLabel,
    children,
    anchor,
    anchorHoverGuard = false,
    autoFocus = true,
    backdropClassName = "",
    className = "",
    position,
    role = "menu",
    style,
    onMouseEnter,
    onMouseLeave,
    onClose,
  },
  forwardedRef,
) {
  const { t } = useI18n();
  const menu = useRef<HTMLDivElement>(null);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const closingRef = useRef(false);
  const [closing, setClosing] = useState(false);
  const [anchorGuardStyle, setAnchorGuardStyle] = useState<CSSProperties>();
  const [computedPosition, setComputedPosition] = useState<CSSProperties>();
  const close = useCallback<MenuClose>((after) => {
    if (closingRef.current) return;
    closingRef.current = true;
    afterClose.current = after;
    setClosing(true);
  }, []);

  useImperativeHandle(forwardedRef, () => ({ close }), [close]);

  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    return watchMenuPosition(element, {
      anchor,
      position,
      anchorHoverGuard,
      onPosition: (next, guard) => {
        setComputedPosition(next);
        setAnchorGuardStyle(guard);
      },
      onClose: close,
    });
  }, [anchor, anchorHoverGuard, position, close]);

  useLayoutEffect(() => {
    const element = menu.current;
    const previous = document.activeElement;
    const back = () => close();
    element?.addEventListener("gamepadback", back);
    return () => {
      element?.removeEventListener("gamepadback", back);
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        element?.contains(document.activeElement)
      )
        previous.focus();
    };
  }, [close]);

  useEffect(() => {
    if (autoFocus) {
      const firstAction = menu.current?.querySelector<HTMLButtonElement>(
        "button:not(:disabled)",
      );
      (firstAction ?? (role === "dialog" ? menu.current : undefined))?.focus();
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [autoFocus, close, role]);

  useEffect(() => {
    if (!closing) return;
    const finish = () => {
      onClose();
      afterClose.current?.();
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    const timeout = window.setTimeout(finish, 170);
    return () => window.clearTimeout(timeout);
  }, [closing, onClose]);

  return createPortal(
    <>
      <button
        className={`menu-backdrop ${backdropClassName} ${closing ? "menu-backdrop-closing" : ""}`}
        type="button"
        aria-label={t("closeMenu", { label: ariaLabel })}
        onClick={() => close()}
      />
      {anchorGuardStyle && (
        <div
          className="menu-anchor-hover-guard"
          style={anchorGuardStyle}
          aria-hidden="true"
          onMouseEnter={closing ? undefined : onMouseEnter}
          onMouseLeave={closing ? undefined : onMouseLeave}
          onClick={() => {
            // The guard exists only to bridge the gap between an anchor and
            // its hover-opened menu. Forward its click so the trigger remains
            // the single owner of menu toggle semantics.
            anchor?.click();
          }}
        />
      )}
      <div
        ref={menu}
        data-gamepad-scope
        className={`menu ${className} ${closing ? "menu-closing" : ""}`}
        role={role}
        aria-label={ariaLabel}
        tabIndex={role === "dialog" ? -1 : undefined}
        style={{ ...computedPosition, ...style }}
        onMouseEnter={closing ? undefined : onMouseEnter}
        onMouseLeave={closing ? undefined : onMouseLeave}
      >
        {typeof children === "function" ? children(close) : children}
      </div>
    </>,
    document.body,
  );
});

export default Menu;
