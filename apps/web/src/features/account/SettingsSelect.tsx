import type { MouseEvent, ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export default function SettingsSelect({
  id,
  name,
  label,
  value,
  disabled,
  onChange,
  children,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  disabled?: boolean;
  onChange(value: string): void;
  children: ReactNode;
}) {
  return (
    <label
      className="settings-list-item settings-list-select"
      htmlFor={id}
      onClick={openSelectPicker}
    >
      <span>{label}</span>
      <select
        id={id}
        name={name}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
      <ChevronRight
        className="settings-select-chevron"
        size={18}
        aria-hidden="true"
      />
    </label>
  );
}

function openSelectPicker(event: MouseEvent<HTMLLabelElement>) {
  const select = event.currentTarget.querySelector("select");
  if (
    !select ||
    select.disabled ||
    select.contains(event.target as Node) ||
    typeof select.showPicker !== "function"
  )
    return;
  select.focus({ preventScroll: true });
  try {
    select.showPicker();
    event.preventDefault();
  } catch {
    /* Keep native label activation when the picker is unavailable. */
  }
}
