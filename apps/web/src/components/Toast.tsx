import { useEffect, useState } from "react";

export default function Toast({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss(): void;
}) {
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches
      ? 0
      : 180;
    const closeTimer = window.setTimeout(() => setClosing(true), 2500);
    const dismissTimer = window.setTimeout(onDismiss, 2500 + duration);
    return () => {
      window.clearTimeout(closeTimer);
      window.clearTimeout(dismissTimer);
    };
  }, [onDismiss]);
  return (
    <div
      className={`toast${closing ? " toast-closing" : ""}`}
      role="status"
      aria-live="polite"
    >
      {message}
    </div>
  );
}
