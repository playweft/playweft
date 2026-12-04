import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import {
  applyAppLoadPolicy,
  readAppLoadPolicy,
  type AppLoadPolicy,
} from "@/app/app-load-policy";
import {
  beginCloudflareOAuth,
  getCloudflareAccounts,
  getCloudflareStatus,
  selectCloudflareAccount,
  type CloudflareAccountsResponse,
  type CloudflareStatus,
} from "@/platform/platform-api";
import RestorePresetGamesButton from "@/features/library/RestorePresetGamesButton";
import ErrorToast from "@/components/ErrorToast";
import { useI18n } from "@/app/i18n";
import AppearanceDialog from "./AppearanceDialog";
import SettingsPanel from "./SettingsPanel";
import SettingsSelect from "./SettingsSelect";

export default function SettingsDialog({ onBack }: { onBack(): void }) {
  const { t } = useI18n();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [loadPolicy, setLoadPolicy] = useState(readAppLoadPolicy);
  const [applyingPolicy, setApplyingPolicy] = useState(false);
  const [cloudflareStatus, setCloudflareStatus] = useState<
    CloudflareStatus | undefined
  >();
  const [cloudflareOAuthFailed, setCloudflareOAuthFailed] = useState(
    cloudflareOAuthFailureFromLocation,
  );
  const [cloudflareOAuthStarting, setCloudflareOAuthStarting] = useState(false);
  const [cloudflareAccounts, setCloudflareAccounts] = useState<
    CloudflareAccountsResponse | undefined
  >();
  const [updatingCloudflareAccount, setUpdatingCloudflareAccount] =
    useState(false);
  useEffect(() => {
    let cancelled = false;
    void getCloudflareStatus()
      .then((status) => {
        if (!cancelled) setCloudflareStatus(status);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!cloudflareStatus?.connected || cloudflareStatus.needsReconnect) {
      setCloudflareAccounts(undefined);
      return;
    }
    let cancelled = false;
    void getCloudflareAccounts()
      .then((accounts) => {
        if (!cancelled) setCloudflareAccounts(accounts);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [cloudflareStatus?.connected, cloudflareStatus?.needsReconnect]);

  useEffect(() => {
    if (!cloudflareOAuthFailed) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("cloudflare") !== "failed") return;
    url.searchParams.delete("cloudflare");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [cloudflareOAuthFailed]);

  const updateLoadPolicy = (nextPolicy: AppLoadPolicy) => {
    if (nextPolicy === loadPolicy || applyingPolicy) return;
    setLoadPolicy(nextPolicy);
    setApplyingPolicy(true);
    void applyAppLoadPolicy(nextPolicy).finally(() => setApplyingPolicy(false));
  };

  const connectCloudflare = () => {
    if (cloudflareOAuthStarting) return;
    setCloudflareOAuthStarting(true);
    void beginCloudflareOAuth().catch(() => {
      setCloudflareOAuthStarting(false);
      setCloudflareOAuthFailed(true);
    });
  };

  const updateCloudflareAccount = (accountId: string) => {
    if (updatingCloudflareAccount || !cloudflareAccounts) return;
    const previousAccountId = cloudflareAccounts.accountId;
    setCloudflareAccounts({ ...cloudflareAccounts, accountId });
    setUpdatingCloudflareAccount(true);
    void selectCloudflareAccount(accountId)
      .catch(() => {
        setCloudflareAccounts((current) =>
          current ? { ...current, accountId: previousAccountId } : current,
        );
      })
      .finally(() => setUpdatingCloudflareAccount(false));
  };

  return (
    <SettingsPanel title={t("settings")} onBack={onBack}>
      <main className="settings-dialog-scroll">
        <div className="settings-dialog-content">
          <section className="settings-card" aria-label={t("appearance")}>
            <button
              className="settings-list-item settings-list-button"
              type="button"
              aria-haspopup="dialog"
              onClick={() => setAppearanceOpen(true)}
            >
              <span>{t("appearance")}</span>
              <ChevronRight
                className="settings-select-chevron"
                size={18}
                aria-hidden="true"
              />
            </button>
          </section>
          <section className="settings-card" aria-label={t("appLoadingMode")}>
            <SettingsSelect
              id="settings-app-load-policy"
              name="appLoadPolicy"
              label={t("appLoadingMode")}
              disabled={applyingPolicy}
              value={loadPolicy}
              onChange={(value) => updateLoadPolicy(value as AppLoadPolicy)}
            >
              <option value="cache-disabled">{t("cacheDisabled")}</option>
              <option value="network-first">{t("networkFirst")}</option>
              <option value="update-prompt">{t("updatePrompt")}</option>
              <option value="local-only">{t("localOnly")}</option>
            </SettingsSelect>
          </section>
          <section className="settings-card" aria-label={t("gameLibrary")}>
            <RestorePresetGamesButton />
          </section>
          {cloudflareStatus?.enabled && (
            <section className="settings-card" aria-label="Cloudflare">
              {cloudflareStatus.connected ? (
                <>
                  <div className="settings-list-item">
                    <span>Cloudflare</span>
                    <span
                      className="settings-list-value"
                      title={
                        cloudflareStatus.displayName ?? cloudflareStatus.email
                      }
                    >
                      {cloudflareStatus.displayName ??
                        cloudflareStatus.email ??
                        t("cloudflareConnected")}
                    </span>
                  </div>
                  {cloudflareStatus.needsReconnect ? (
                    <button
                      className="settings-list-item settings-list-button"
                      type="button"
                      disabled={cloudflareOAuthStarting}
                      onClick={connectCloudflare}
                    >
                      {t("updateCloudflareAuthorization")}
                    </button>
                  ) : (
                    <>
                      {cloudflareAccounts &&
                        cloudflareAccounts.accounts.length > 0 && (
                          <SettingsSelect
                            id="settings-cloudflare-account"
                            name="cloudflareAccountId"
                            label={t("cloudflareAccount")}
                            disabled={updatingCloudflareAccount}
                            value={cloudflareAccounts.accountId ?? ""}
                            onChange={updateCloudflareAccount}
                          >
                            <option value="" disabled>
                              {t("selectCloudflareAccount")}
                            </option>
                            {cloudflareAccounts.accounts.map((account) => (
                              <option key={account.id} value={account.id}>
                                {account.name}
                              </option>
                            ))}
                          </SettingsSelect>
                        )}
                      {!cloudflareStatus.scopes?.includes("ai.write") && (
                        <button
                          className="settings-list-item settings-list-button"
                          type="button"
                          disabled={cloudflareOAuthStarting}
                          onClick={connectCloudflare}
                        >
                          {t("authorizeWorkersAi")}
                        </button>
                      )}
                    </>
                  )}
                </>
              ) : (
                <button
                  className="settings-list-item settings-list-button"
                  type="button"
                  disabled={cloudflareOAuthStarting}
                  onClick={connectCloudflare}
                >
                  {t("connectCloudflare")}
                </button>
              )}
            </section>
          )}
        </div>
      </main>
      {cloudflareOAuthFailed && (
        <ErrorToast
          message={t("cloudflareOAuthFailed")}
          onDismiss={() => setCloudflareOAuthFailed(false)}
        />
      )}
      {appearanceOpen && (
        <AppearanceDialog onBack={() => setAppearanceOpen(false)} />
      )}
    </SettingsPanel>
  );
}

function cloudflareOAuthFailureFromLocation(): boolean {
  return (
    new URL(window.location.href).searchParams.get("cloudflare") === "failed"
  );
}
