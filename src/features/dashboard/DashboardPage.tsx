import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Info,
  LockKeyhole,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { useI18n, type I18nKey } from '../../i18n';
import { codeText } from '../../lib/errors';
import { accountCountLabel } from '../../lib/format';
import type { Route } from '../../lib/routes';
import type { WebsiteDetail } from '../../lib/types';
import { useApp } from '../../state/AppContext';
import {
  AccountAvatar,
  Badge,
  Button,
  Callout,
  cn,
} from '../../components/ui';

const AUTH_SHORT_KEYS: Record<WebsiteDetail['website']['authenticationType'], I18nKey> = {
  browser_session: 'auth.short.browser_session',
  credential_manager: 'auth.short.credential_manager',
  passkey: 'auth.short.passkey',
  manual: 'auth.short.manual',
};

type AttentionTone = 'danger' | 'warn' | 'info' | 'ok';

interface AttentionItem {
  key: string;
  tone: AttentionTone;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function DashboardPage({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const { t } = useI18n();
  const app = useApp();
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

  const websites = app.websites;
  const vault = app.status?.vault;
  const usb = app.status?.usb;
  const browser = app.status?.browser;

  const accountsCount = websites.reduce((sum, w) => sum + w.accounts.length, 0);
  const profilesCount = websites.reduce(
    (sum, w) => sum + w.accounts.filter((a) => a.hasSavedProfile).length,
    0,
  );

  let vaultLabel = t('common.notAvailable');
  let vaultTone: 'ok' | 'warn' | 'danger' | 'neutral' = 'neutral';
  if (vault) {
    if (vault.emergencyLocked) {
      vaultLabel = t('dashboard.metric.vaultEmergency');
      vaultTone = 'danger';
    } else if (!vault.initialized) {
      vaultLabel = t('dashboard.metric.vaultNotSet');
      vaultTone = 'warn';
    } else if (vault.unlocked) {
      vaultLabel = t('dashboard.metric.vaultUnlocked');
      vaultTone = 'ok';
    } else {
      vaultLabel = t('dashboard.metric.vaultLocked');
      vaultTone = 'warn';
    }
  }

  const quickLaunch = websites.filter((w) => w.settings.autoOpen && w.accounts.length > 0);

  async function launch(detail: WebsiteDetail, accountId: string) {
    if (busyAccountId) return;
    setBusyAccountId(accountId);
    try {
      await app.launch(accountId);
      app.notify('ok', t('registry.launchedToast', { name: detail.website.name }));
    } catch (error) {
      const err = error as { code?: string; message?: string };
      app.notify('danger', codeText(t, err.code ?? 'unknown', err.message));
      if (err.code === 'vault_locked') app.openUnlock(t('vault.unlockReason'));
    } finally {
      setBusyAccountId(null);
    }
  }

  const attention: AttentionItem[] = [];
  if (usb && !usb.connected) {
    attention.push({ key: 'usb', tone: 'danger', text: t('dashboard.attention.usb') });
  }
  if (vault?.emergencyLocked) {
    attention.push({
      key: 'emergency',
      tone: 'danger',
      text: t('dashboard.attention.emergency'),
      actionLabel: t('dashboard.unlock'),
      onAction: () => app.openUnlock(t('vault.unlockReason')),
    });
  }
  if (vault && !vault.initialized) {
    attention.push({
      key: 'vault-not-set',
      tone: 'warn',
      text: t('dashboard.attention.vaultNotSet'),
      actionLabel: t('preview.openVault'),
      onAction: () => onNavigate({ name: 'vault' }),
    });
  } else if (vault && vault.initialized && !vault.unlocked) {
    attention.push({
      key: 'vault-locked',
      tone: 'info',
      text: t('dashboard.attention.vaultLocked'),
      actionLabel: t('dashboard.unlock'),
      onAction: () => app.openUnlock(t('vault.unlockReason')),
    });
  }
  if (browser && !browser.available) {
    attention.push({ key: 'browser', tone: 'warn', text: t('dashboard.attention.browser') });
  }
  const unavailableCount = websites.reduce(
    (sum, w) =>
      sum +
      w.sessions.filter(
        (s) =>
          s.hasSavedProfile && (s.availability === 'unavailable' || s.availability === 'expired'),
      ).length,
    0,
  );
  if (unavailableCount > 0) {
    attention.push({
      key: 'unavailable',
      tone: 'warn',
      text: t('dashboard.attention.unavailable', { count: unavailableCount }),
      actionLabel: t('nav.sessions'),
      onAction: () => onNavigate({ name: 'sessions' }),
    });
  }

  const vaultNeedsSetup = vault && !vault.initialized;
  const vaultLocked = vault && vault.initialized && !vault.unlocked;

  return (
    <div className="enter mx-auto w-full max-w-[1440px] px-6 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
            {t('dashboard.title')}
          </h1>
          <p className="mt-1.5 max-w-[66ch] text-sm leading-relaxed text-muted">
            {t('dashboard.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {vaultNeedsSetup ? (
            <Button variant="secondary" onClick={() => onNavigate({ name: 'vault' })}>
              {t('preview.openVault')}
            </Button>
          ) : vaultLocked ? (
            <Button
              variant="secondary"
              onClick={() => app.openUnlock(t('vault.unlockReason'))}
              icon={<LockKeyhole className="h-4 w-4" aria-hidden="true" />}
            >
              {t('dashboard.unlock')}
            </Button>
          ) : null}
          <Button
            variant="primary"
            onClick={() => onNavigate({ name: 'add' })}
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            {t('registry.add')}
          </Button>
        </div>
      </div>

      <section
        className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-card lg:grid-cols-4"
        aria-label={t('dashboard.title')}
      >
        <div className="bg-surface px-5 py-4">
          <p className="text-xs text-muted">{t('dashboard.metric.websites')}</p>
          <p className="tabular mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {websites.length}
          </p>
        </div>
        <div className="bg-surface px-5 py-4">
          <p className="text-xs text-muted">{t('dashboard.metric.accounts')}</p>
          <p className="tabular mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {accountsCount}
          </p>
        </div>
        <div className="bg-surface px-5 py-4">
          <p className="text-xs text-muted">{t('dashboard.metric.profiles')}</p>
          <p className="tabular mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {profilesCount}
          </p>
          <p className="mt-1.5 text-[11px] leading-snug text-faint">{t('dashboard.metric.profilesHint')}</p>
        </div>
        <div className="bg-surface px-5 py-4">
          <p className="text-xs text-muted">{t('dashboard.metric.vault')}</p>
          <p className="mt-2 flex items-center gap-2 text-[16px] font-semibold leading-none tracking-[-0.01em] text-ink">
            <span
              className={cn(
                'h-2 w-2 shrink-0 rounded-full',
                vaultTone === 'ok'
                  ? 'bg-ok'
                  : vaultTone === 'danger'
                    ? 'bg-danger'
                    : vaultTone === 'warn'
                      ? 'bg-warn'
                      : 'bg-faint',
              )}
              aria-hidden="true"
            />
            {vaultLabel}
          </p>
        </div>
      </section>

      {app.websitesLoading && websites.length === 0 ? (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]" aria-busy="true">
          <div className="flex flex-col gap-6">
            <div className="h-44 animate-pulse rounded-2xl border border-line bg-surface" />
            <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" />
          </div>
          <div className="h-56 animate-pulse rounded-2xl border border-line bg-surface" />
        </div>
      ) : app.websitesError && websites.length === 0 ? (
        <div className="mt-6 max-w-[640px]">
          <Callout
            tone="danger"
            action={
              <Button size="sm" variant="secondary" onClick={() => void app.refreshAll()}>
                {t('common.retry')}
              </Button>
            }
          >
            {codeText(t, app.websitesError.code, app.websitesError.message)}
          </Callout>
        </div>
      ) : websites.length === 0 ? (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-14 text-center">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-raised text-accent"
              aria-hidden="true"
            >
              <LockKeyhole className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-ink">{t('registry.emptyTitle')}</h2>
            <p className="mt-1.5 max-w-[48ch] text-sm leading-relaxed text-muted">
              {t('registry.emptyBody')}
            </p>
            <Button
              variant="primary"
              className="mt-5"
              onClick={() => onNavigate({ name: 'add' })}
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              {t('dashboard.addFirst')}
            </Button>
          </div>
          <AttentionPanel items={attention} />
        </div>
      ) : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-6">
            <section
              className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
              aria-labelledby="dashboard-quick-title"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="dashboard-quick-title" className="text-[15px] font-semibold text-ink">
                    {t('dashboard.quick.title')}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    {t('dashboard.quick.subtitle')}
                  </p>
                </div>
              </div>
              {quickLaunch.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-line-strong bg-bg/40 px-4 py-4 text-[13px] leading-relaxed text-muted">
                  {t('dashboard.quick.empty')}
                </p>
              ) : (
                <ul className="mt-4 flex flex-col divide-y divide-line">
                  {quickLaunch.map((detail) => {
                    const account = detail.accounts[0];
                    const busy = busyAccountId === account.id;
                    return (
                      <li key={detail.website.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                        <AccountAvatar
                          color={account.color}
                          icon={account.icon}
                          initial={account.displayName || detail.website.name}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{detail.website.name}</p>
                          <p className="truncate text-xs text-muted">
                            {account.displayName} · <span className="font-mono text-[11.5px]">{detail.website.domain}</span>
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`${t('dashboard.quick.launch')} — ${detail.website.name}`}
                          loading={busy}
                          disabled={Boolean(busyAccountId) && !busy}
                          onClick={() => void launch(detail, account.id)}
                          icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          {t('dashboard.quick.launch')}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section
              className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
              aria-labelledby="dashboard-recent-title"
            >
              <div className="flex items-start justify-between gap-4">
                <h2 id="dashboard-recent-title" className="text-[15px] font-semibold text-ink">
                  {t('dashboard.recent.title')}
                </h2>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onNavigate({ name: 'registry' })}
                  icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {t('dashboard.recent.viewAll')}
                </Button>
              </div>
              <ul className="mt-3 flex flex-col divide-y divide-line">
                {websites.slice(0, 6).map((detail) => {
                  const account = detail.accounts[0];
                  const saved = detail.accounts.some((a) => a.hasSavedProfile);
                  return (
                    <li key={detail.website.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <AccountAvatar
                        color={account?.color ?? 'blue'}
                        icon={account?.icon ?? 'letter'}
                        initial={account?.displayName || detail.website.name}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{detail.website.name}</p>
                        <p className="truncate font-mono text-[11.5px] text-muted">
                          {detail.website.domain}
                        </p>
                      </div>
                      <div className="hidden flex-wrap items-center gap-1.5 sm:flex">
                        <Badge tone="neutral">{t(`category.${detail.website.category}`)}</Badge>
                        <Badge tone="accent">{t(AUTH_SHORT_KEYS[detail.website.authenticationType])}</Badge>
                        <Badge tone={saved ? 'ok' : 'outline'}>
                          {saved ? t('registry.profileSaved') : t('registry.noProfile')}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted sm:hidden">
                        {accountCountLabel(t, detail.accounts.length)}
                      </span>
                      {account ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`${t('registry.launch')} — ${detail.website.name}`}
                          loading={busyAccountId === account.id}
                          disabled={Boolean(busyAccountId) && busyAccountId !== account.id}
                          onClick={() => void launch(detail, account.id)}
                        >
                          {t('registry.launch')}
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <AttentionPanel items={attention} />
        </div>
      )}
    </div>
  );
}

function AttentionPanel({ items }: { items: AttentionItem[] }) {
  const { t } = useI18n();
  return (
    <section
      className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
      aria-labelledby="dashboard-attention-title"
    >
      <h2 id="dashboard-attention-title" className="text-[15px] font-semibold text-ink">
        {t('dashboard.attention.title')}
      </h2>
      {items.length === 0 ? (
        <p className="mt-4 flex items-start gap-2.5 text-[13px] leading-relaxed text-muted">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
          <span>{t('dashboard.attention.allGood')}</span>
        </p>
      ) : (
        <ul className="mt-4 flex flex-col divide-y divide-line">
          {items.map((item) => (
            <li key={item.key} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span
                className={cn(
                  'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border',
                  item.tone === 'danger'
                    ? 'border-danger/25 bg-danger-soft text-danger'
                    : item.tone === 'warn'
                      ? 'border-warn/30 bg-warn-soft text-warn'
                      : 'border-line bg-raised text-muted',
                )}
                aria-hidden="true"
              >
                {item.tone === 'info' ? <Info className="h-3 w-3" /> : <TriangleAlert className="h-3 w-3" />}
              </span>
              <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink">{item.text}</p>
              {item.actionLabel && item.onAction ? (
                <Button size="sm" variant="secondary" onClick={item.onAction}>
                  {item.actionLabel}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
