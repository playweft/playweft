import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/app/i18n";

export default function SettingsPanel({
  title,
  onBack,
  slide = false,
  children,
}: {
  title: string;
  onBack(): void;
  slide?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [closing, setClosing] = useState(false);
  const finished = useRef(false);
  const latestBack = useRef(onBack);
  latestBack.current = onBack;
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    latestBack.current();
  };
  const close = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) finish();
    else setClosing(true);
  };
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    back.current?.focus({ preventScroll: true });
    return () => element.close();
  }, []);
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(finish, 300);
    return () => window.clearTimeout(timer);
  }, [closing]);
  return (
    <dialog
      ref={dialog}
      className={`settings-dialog-layer${slide ? " settings-dialog-slide" : ""}${closing ? " settings-dialog-closing" : ""}`}
      aria-labelledby={titleId}
      inert={closing}
      onAnimationEnd={(event) => {
        if (closing && event.target === event.currentTarget) finish();
      }}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
    >
      <header className="settings-dialog-header">
        <button
          ref={back}
          className="settings-dialog-back"
          type="button"
          aria-label={t("back")}
          onClick={close}
        >
          <ArrowLeft aria-hidden="true" />
        </button>
        <h2 id={titleId}>{title}</h2>
      </header>
      {children}
    </dialog>
  );
}
