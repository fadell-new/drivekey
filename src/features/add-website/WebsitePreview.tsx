import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Globe,
  LockKeyhole,
  Minus,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { collapseWhitespace, parseWebsiteUrl, validateAllowlistEntry } from '../../lib/validation';
import type { VaultStatus } from '../../lib/types';
import { AccountAvatar, Badge, Button, cn } from '../../components/ui';
import { AUTH_OPTIONS, type AddWebsiteFormState } from './types';

function WebsitePreviewIcon({
  iconUrl,
  color,
  icon,
  initial,
}: {
  iconUrl: string;
  color: AddWebsiteFormState['color'];
  icon: AddWebsiteFormState['icon'];
  initial: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = iconUrl.trim();
  const usable = url.length > 0 && parseWebsiteUrl(url, false).ok && url.startsWith('https://');

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (usable && !failed) {
    return (
      <img
        src={url}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-14 w-14 shrink-0 rounded-2xl border border-line bg-raised object-contain p-2"
      />
    );
  }
  return <AccountAvatar color={color} icon={icon} initial={initial} size="xl" />;
}

interface PostureItem {
  key: string;
  tone: 'ok' | 'off' | 'warn';
}

export function WebsitePreview({
  state,
  vault,
  statusLoading,
  onOpenVault,
  onUnlock,
}: {
  state: AddWebsiteFormState;
  vault: VaultStatus | null;
  statusLoading: boolean;
  onOpenVault: () => void;
  onUnlock: () => void;
}) {
  const { t } = useI18n();
  const name = collapseWhitespace(state.name);
  const parsed = parseWebsiteUrl(state.url, !state.enforceHttps);
  const normalizedUrl = parsed.ok && parsed.parsed ? parsed.parsed.url : null;
  const domain = parsed.ok && parsed.parsed ? parsed.parsed.domain : state.domain.trim();
  const isHttp = parsed.ok && parsed.parsed?.scheme === 'http';
  const accountName = collapseWhitespace(state.accountDisplayName);
  const authOption = AUTH_OPTIONS.find((option) => option.value === state.authType) ?? AUTH_OPTIONS[0];

  const pendingEntry = state.allowlistInput.trim();
  const pendingValid = pendingEntry.length > 0 && validateAllowlistEntry(pendingEntry) === null;
  const allowCount = state.allowlist.length + (pendingValid ? 1 : 0);

  const posture: PostureItem[] = [
    state.enforceHttps
      ? { key: 'preview.check.https', tone: 'ok' }
      : { key: 'preview.check.httpsOff', tone: 'warn' },
    state.requireUnlock
      ? { key: 'preview.check.unlock', tone: 'ok' }
      : { key: 'preview.check.unlockOff', tone: 'off' },
  ];
  if (state.authType === 'credential_manager') {
    if (state.disableAutofill) {
      posture.push({ key: 'preview.check.autofillDisabled', tone: 'ok' });
    } else if (state.requireAuthBeforeAutofill) {
      posture.push({ key: 'preview.check.autofillRestricted', tone: 'ok' });
    }
  }
  if (allowCount > 0) {
    posture.push({
      key: allowCount === 1 ? 'preview.check.allowlistOne' : 'preview.check.allowlistOther',
      tone: 'ok',
    });
  }
  posture.push({ key: 'preview.check.clearWorkspace', tone: state.clearWorkspaceOnExit ? 'ok' : 'off' });
  if (state.authType === 'browser_session') {
    posture.push({
      key: state.sessionPersistence ? 'preview.check.persistence' : 'preview.check.persistenceOff',
      tone: state.sessionPersistence ? 'ok' : 'off',
    });
  }

  const vaultState = statusLoading
    ? 'loading'
    : !vault
      ? 'unknown'
      : !vault.initialized
        ? 'not-set'
        : vault.unlocked
          ? 'unlocked'
          : 'locked';

  return (
    <aside className="flex flex-col gap-4" aria-label={t('preview.title')}>
      <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-sm font-semibold text-ink">{t('preview.title')}</h2>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ok">
            <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
            {t('preview.live')}
          </span>
        </header>

        <div className="px-5 py-5">
          <div className="rounded-xl border border-line bg-bg/60 p-3.5">
            <div className="flex items-center gap-2 font-mono text-[11px] text-faint">
              <span className="flex gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
                <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
                <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
              </span>
              <span className="ml-1 inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] text-muted">
                {isHttp ? (
                  <AlertTriangle className="h-3 w-3 text-warn" aria-hidden="true" />
                ) : (
                  <LockKeyhole className="h-3 w-3 text-ok" aria-hidden="true" />
                )}
                <span className="max-w-[210px] truncate">
                  {parsed.ok && parsed.parsed
                    ? parsed.parsed.origin.replace(/^https?:\/\//, '')
                    : t('preview.notSet')}
                </span>
              </span>
            </div>

            <div className="mt-4 flex items-start gap-3.5">
              <WebsitePreviewIcon
                iconUrl={state.iconUrl}
                color={state.color}
                icon={state.icon}
                initial={name || domain || '?'}
              />
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    'break-words text-[17px] font-semibold leading-snug tracking-[-0.01em]',
                    name ? 'text-ink' : 'text-muted',
                  )}
                >
                  {name || t('preview.accountPlaceholder')}
                </p>
                {normalizedUrl ? (
                  <p className="mt-1 break-all font-mono text-[11.5px] leading-relaxed text-muted">
                    {normalizedUrl}
                  </p>
                ) : (
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    {state.url.trim() ? t('preview.invalidUrl') : t('preview.notSet')}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone="neutral">{t(`category.${state.category}`)}</Badge>
                  {isHttp ? <Badge tone="danger">{t('preview.httpWarning')}</Badge> : null}
                </div>
              </div>
            </div>
          </div>

          <dl className="mt-4 divide-y divide-line text-[13px]">
            <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 py-2.5">
              <dt className="text-muted">{t('preview.normalizedUrl')}</dt>
              <dd className="break-all font-mono text-[12px] text-ink">
                {normalizedUrl ?? <span className="font-sans text-muted">{t('preview.notSet')}</span>}
              </dd>
            </div>
            <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 py-2.5">
              <dt className="text-muted">{t('preview.domain')}</dt>
              <dd className="break-all font-mono text-[12px] text-ink">
                {domain || <span className="font-sans text-muted">{t('preview.notSet')}</span>}
                {parsed.ok && parsed.parsed && parsed.parsed.domain !== parsed.parsed.unicodeDomain ? (
                  <span className="block font-sans text-[11px] text-muted">{parsed.parsed.unicodeDomain}</span>
                ) : null}
              </dd>
            </div>
            <div className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-3 py-2.5">
              <dt className="text-muted">{t('preview.account')}</dt>
              <dd className="min-w-0">
                <span className="flex items-center gap-2.5">
                  <AccountAvatar
                    color={state.color}
                    icon={state.icon}
                    initial={accountName || name || '?'}
                    size="sm"
                  />
                  <span className="min-w-0">
                    <span className={cn('block truncate text-[13px]', accountName ? 'text-ink' : 'text-muted')}>
                      {accountName || t('preview.accountPlaceholder')}
                    </span>
                    {state.usernameLabel.trim() ? (
                      <span className="block truncate text-[11.5px] text-muted">{state.usernameLabel.trim()}</span>
                    ) : null}
                  </span>
                </span>
              </dd>
            </div>
            <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 py-2.5">
              <dt className="text-muted">{t('preview.authentication')}</dt>
              <dd className="text-ink">{t(authOption.labelKey)}</dd>
            </div>
            <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 py-2.5">
              <dt className="text-muted">{t('preview.security')}</dt>
              <dd className="flex flex-wrap gap-1.5">
                <Badge tone={state.enforceHttps ? 'ok' : 'warn'}>{state.enforceHttps ? 'HTTPS' : 'HTTP'}</Badge>
                {state.requireUnlock ? <Badge tone="accent">{t('preview.check.unlock')}</Badge> : null}
                {allowCount > 0 ? (
                  <Badge tone="accent">
                    {t(allowCount === 1 ? 'preview.check.allowlistOne' : 'preview.check.allowlistOther', {
                      count: allowCount,
                    })}
                  </Badge>
                ) : null}
              </dd>
            </div>
          </dl>
        </div>

        <div className="border-t border-line px-5 py-4">
          <h3 className="flex items-center gap-2 text-[13px] font-medium text-ink">
            <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
            {t('preview.posture')}
          </h3>
          <ul className="mt-3 flex flex-col gap-2">
            {posture.map((item) => (
              <li key={item.key} className="flex items-center gap-2.5 text-[12.5px]">
                <span
                  className={cn(
                    'flex h-4 w-4 shrink-0 items-center justify-center rounded-full',
                    item.tone === 'ok'
                      ? 'bg-ok-soft text-ok'
                      : item.tone === 'warn'
                        ? 'bg-warn-soft text-warn'
                        : 'bg-raised text-faint',
                  )}
                  aria-hidden="true"
                >
                  {item.tone === 'ok' ? (
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  ) : item.tone === 'warn' ? (
                    <AlertTriangle className="h-2.5 w-2.5" />
                  ) : (
                    <Minus className="h-2.5 w-2.5" strokeWidth={3} />
                  )}
                </span>
                <span className={item.tone === 'off' ? 'text-muted' : 'text-ink'}>
                  {t(item.key as Parameters<typeof t>[0], { count: allowCount })}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="flex items-start gap-2 border-t border-line px-5 py-3.5 text-[11.5px] leading-relaxed text-faint">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('preview.disclaimer')}</span>
        </p>
      </section>

      <section className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4 shadow-card">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
              vaultState === 'unlocked'
                ? 'border-ok/25 bg-ok-soft text-ok'
                : vaultState === 'loading' || vaultState === 'unknown'
                  ? 'border-line bg-raised text-muted'
                  : 'border-warn/30 bg-warn-soft text-warn',
            )}
            aria-hidden="true"
          >
            <LockKeyhole className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-ink">{t('preview.vault')}</p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              {vaultState === 'loading'
                ? t('common.loading')
                : vaultState === 'unknown'
                  ? t('errors.vault_unavailable')
                  : vaultState === 'not-set'
                    ? t('preview.vaultNotSet')
                    : vaultState === 'unlocked'
                      ? t('preview.vaultUnlocked')
                      : t('preview.vaultLocked')}
            </p>
          </div>
        </div>
        {vaultState === 'locked' ? (
          <Button size="sm" variant="secondary" onClick={onUnlock}>
            {t('status.unlockCta')}
          </Button>
        ) : vaultState === 'not-set' || vaultState === 'unlocked' ? (
          <Button size="sm" variant="ghost" onClick={onOpenVault} icon={<Globe className="h-3.5 w-3.5" aria-hidden="true" />}>
            {t('preview.openVault')}
          </Button>
        ) : null}
      </section>
    </aside>
  );
}
