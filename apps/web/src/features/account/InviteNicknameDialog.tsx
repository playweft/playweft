import { useLayoutEffect, useRef, useState } from "react";
import Dialog from "@/components/Dialog";
import { useI18n } from "@/app/i18n";
import {
  MAX_PLAYER_NICKNAME_LENGTH,
  normalizePlayerNickname,
} from "./player-profile";

export default function InviteNicknameDialog({
  nickname,
  onComplete,
}: {
  nickname: string;
  onComplete(value: string): void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // React's autoFocus runs before the native dialog is opened.
  useLayoutEffect(() => input.current?.focus(), []);
  const value = normalizePlayerNickname(draft);
  return (
    <Dialog
      title={t("inviteNicknameTitle")}
      onDismiss={() => onComplete(nickname)}
      footer={
        <footer className="dialog-split-actions">
          <button type="button" onClick={() => onComplete(nickname)}>
            {t("skip")}
          </button>
          <button type="submit" form="invite-nickname-form" disabled={!value}>
            {t("useNickname")}
          </button>
        </footer>
      }
    >
      <form
        id="invite-nickname-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (value) onComplete(value);
        }}
      >
        <div className="nickname-field">
          <label htmlFor="invite-nickname">{t("nickname")}</label>
          <input
            ref={input}
            id="invite-nickname"
            name="nickname"
            autoComplete="nickname"
            autoFocus
            maxLength={MAX_PLAYER_NICKNAME_LENGTH}
            placeholder={nickname}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
      </form>
    </Dialog>
  );
}
