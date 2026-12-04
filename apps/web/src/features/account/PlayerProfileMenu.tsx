import { LogIn, LogOut, Pencil, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import AnchoredMenu from "@/components/AnchoredMenu";
import Dialog from "@/components/Dialog";
import SettingsDialog from "@/features/account/SettingsDialog";
import UserAvatar from "./UserAvatar";
import { useI18n } from "@/app/i18n";
import {
  logoutPlatformSession,
  type PlatformSessionStatus,
  xLoginUrl,
  oidcLoginUrl,
} from "@/platform/platform-api";
import {
  MAX_PLAYER_NICKNAME_LENGTH,
  normalizePlayerNickname,
} from "@/features/account/player-profile";

export default function PlayerProfileMenu({
  active = true,
  navigationKey,
  platformSession: session,
  nickname,
  onNicknameChange,
}: {
  active?: boolean;
  navigationKey?: string;
  platformSession?: PlatformSessionStatus;
  nickname: string;
  onNicknameChange(value: string): void;
}) {
  const { t } = useI18n();
  const [nicknameDialogOpen, setNicknameDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(
    () => active && openSettingsFromLocation(),
  );
  const [draftNickname, setDraftNickname] = useState(nickname);
  const previousNavigationKey = useRef(navigationKey);

  useEffect(() => {
    const changed = previousNavigationKey.current !== navigationKey;
    previousNavigationKey.current = navigationKey;
    if (!active || changed) {
      setNicknameDialogOpen(false);
      setSettingsOpen(false);
    }
  }, [navigationKey, active]);

  useEffect(() => {
    if (!active) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("settings") !== "1") return;
    url.searchParams.delete("settings");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [active]);

  const editNickname = () => {
    setDraftNickname(nickname || session?.name || "");
    setNicknameDialogOpen(true);
  };

  const signInWithX = () => window.location.assign(xLoginUrl());
  const signOut = async () => {
    try {
      await logoutPlatformSession();
    } finally {
      window.location.assign("/");
    }
  };

  const signedIn = session?.provider === "x" || session?.provider === "oidc";
  const avatarUrl = signedIn ? session?.avatarUrl : undefined;

  const accountAvatar = <UserAvatar src={avatarUrl} width={36} height={36} />;

  return (
    <div className="player-profile">
      <AnchoredMenu
        resetKey={navigationKey}
        ariaLabel={t("accountMenu")}
        backdropClassName="profile-menu-backdrop"
        className="profile-menu"
        disabled={!active || nicknameDialogOpen || settingsOpen}
        openOnHover
        trigger={({
          anchorRef,
          expanded,
          onClick,
          onOpen,
          onMouseEnter,
          onMouseLeave,
        }) => (
          <button
            ref={anchorRef}
            className="player-profile-button"
            type="button"
            aria-label={t("accountMenu")}
            aria-haspopup="menu"
            aria-expanded={expanded}
            title={nickname || t("accountMenu")}
            onClick={onClick}
            onContextMenu={(event) => {
              event.preventDefault();
              onOpen();
            }}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
          >
            {accountAvatar}
          </button>
        )}
      >
        {(closeMenu) => (
          <>
            <div className="profile-menu-account">
              <span className="profile-menu-avatar" aria-hidden="true">
                {accountAvatar}
              </span>
              <div
                className={`profile-menu-nickname${nickname || session?.name ? "" : " profile-menu-nickname-empty"}`}
                title={nickname || session?.name || t("nicknameNotSet")}
              >
                <span>{nickname || session?.name || t("nicknameNotSet")}</span>
                {signedIn && session?.username && (
                  <small>
                    @{session.username}
                    {session.provider === "x" ? " · X" : ""}
                  </small>
                )}
              </div>
            </div>
            <div className="profile-menu-divider" role="separator" />
            <button
              type="button"
              role="menuitem"
              onClick={() => closeMenu(() => setSettingsOpen(true))}
            >
              <Settings aria-hidden="true" />
              <span>{t("settings")}</span>
            </button>
            <div className="profile-menu-divider" role="separator" />
            {signedIn ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => closeMenu(() => void signOut())}
              >
                <LogOut aria-hidden="true" />
                <span>{t("signOut")}</span>
              </button>
            ) : (
              <>
                {session?.loginProviders?.oidc && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() =>
                      closeMenu(() => window.location.assign(oidcLoginUrl()))
                    }
                  >
                    <LogIn aria-hidden="true" />
                    <span>{t("signInWithSso")}</span>
                  </button>
                )}
                {session?.loginProviders?.x && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => closeMenu(signInWithX)}
                  >
                    <LogIn aria-hidden="true" />
                    <span>{t("signInWithX")}</span>
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => closeMenu(editNickname)}
            >
              <Pencil aria-hidden="true" />
              <span>{t("editNickname")}</span>
            </button>
          </>
        )}
      </AnchoredMenu>
      {nicknameDialogOpen && (
        <Dialog
          title={t("editNickname")}
          onDismiss={() => setNicknameDialogOpen(false)}
          actionsLayout="split"
          actions={[
            { label: t("cancel") },
            {
              label: t("save"),
              variant: "primary",
              onSelect: () =>
                onNicknameChange(normalizePlayerNickname(draftNickname)),
            },
          ]}
        >
          <label className="nickname-field">
            <span>{t("nickname")}</span>
            <input
              autoFocus
              type="text"
              maxLength={MAX_PLAYER_NICKNAME_LENGTH}
              placeholder={t("nicknamePlaceholder")}
              value={draftNickname}
              onChange={(event) => setDraftNickname(event.target.value)}
            />
            <small>{t("nicknameStoredLocally")}</small>
          </label>
        </Dialog>
      )}
      {settingsOpen && <SettingsDialog onBack={() => setSettingsOpen(false)} />}
    </div>
  );
}

function openSettingsFromLocation(): boolean {
  return new URL(window.location.href).searchParams.get("settings") === "1";
}
