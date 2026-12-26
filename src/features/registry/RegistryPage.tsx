import { useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { codeText } from '../../lib/errors';
import type { Route } from '../../lib/routes';
import { shortId } from '../../lib/format';
import type { WebsiteDetail } from '../../lib/types';
import { useApp } from '../../state/AppContext';
import {
  AccountAvatar,
  Badge,
  Button,
  Callout,
  Modal,
  cn,
} from '../../components/ui';
import type { I18nKey } from '../../i18n';

const AUTH_SHORT_KEYS: Record<WebsiteDetail['website']['authenticationType'], I18nKey> = {
  browser_session: 'auth.short.browser_session',
  credential_manager: 'auth.short.credential_manager',
  passkey: 'auth.short.passkey',
  manual: 'auth.short.manual',
};

export function RegistryPage({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const { t } = useI18n();
  const app = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebsiteDetail | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const categoriesInUse = Array.from(new Set(app.websites.map((w) => w.website.category)));
  const total = app.websites.length;
  const q = query.trim().toLowerCase();
  const filtered = app.websites.filter((detail) => {
    const matchesCategory = category === 'all' || detail.website.category === category;
    if (!matchesCategory) return false;
    if (!q) return true;
    const haystack = [
      detail.website.name,
      detail.website.domain,
      ...detail.accounts.flatMap((a) => [a.displayName, a.usernameLabel]),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  async function runAction(key: string, action: () => Promise<void>) {
    if (busyKey) return;
    setBusyKey(key);
    try {
      // app.launch / app.beginAuth / app.saveProfile already refresh global state.
      await action();
    } finally {
      setBusyKey(null);
    }
  }

  async function launch(detail: WebsiteDetail, accountId: string, key: string) {
    await runAction(key, async () => {
      try {
        const result = await app.launch(accountId);
        app.notify('ok', t('registry.launchedToast', { name: detail.website.name, mode: result?.mode ?? '' }));
      } catch (error) {
        const err = error as { code?: string; message?: string };
        app.notify('danger', codeText(t, err.code ?? 'unknown', err.message));
        if (err.code === 'vault_locked') app.openUnlock(t('vault.unlockReason'));
      }
    });
  }

  async function reauth(detail: WebsiteDetail, accountId: string, authType: WebsiteDetail['website']['authenticationType'], key: string) {
    await runAction(key, async () => {
      try {
        if (authType === 'browser_session') {
          await app.beginAuth(accountId);
          app.notify('ok', t('registry.authStartedToast', { name: detail.website.name }));
        } else {
          await app.launch(accountId);
          app.notify('ok', t('registry.launchedToast', { name: detail.website.name, mode: '' }));
        }
      } catch (error) {
        const err = error as { code?: string; message?: string };
        app.notify('danger', codeText(t, err.code ?? 'unknown', err.message));
        if (err.code === 'vault_locked') app.openUnlock(t('vault.unlockReason'));
      }
    });
  }

  async function saveProfile(detail: WebsiteDetail, accountId: string, key: string) {
    await runAction(key, async () => {
      try {
        await app.saveProfile(accountId);
        app.notify('ok', t('registry.profileSavedToast', { name: detail.website.name }));
      } catch (error) {
        const err = error as { code?: string; message?: string };
        app.notify('danger', codeText(t, err.code ?? 'unknown', err.message));
        if (err.code === 'vault_locked') app.openUnlock(t('vault.unlockReason'));
      }
    });
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteWebsite(deleteTarget.website.id);
      app.notify('ok', t('registry.deletedToast', { name: deleteTarget.website.name }));
      setDeleteTarget(null);
      await app.refreshAll();
    } catch (error) {
      const err = error as { code?: string; message?: string };
      setDeleteError(codeText(t, err.code ?? 'unknown', err.message));
    } finally {
      setDeleting(false);
    }
  }

  const vaultLocked = Boolean(app.status?.vault.initialized && !app.status.vault.unlocked);

  return (
    <div className="enter mx-auto w-full max-w-[1440px] px-6 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
            {t('registry.title')}
          </h1>
          <p className="mt-1.5 max-w-[66ch] text-sm leading-relaxed text-muted">
            {t('registry.subtitle')}
          </p>
        </div>
        <Button
          variant="primary"
          onClick={() => onNavigate({ name: 'add' })}
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          {t('registry.add')}
        </Button>
      </div>

      {vaultLocked && total > 0 ? (
        <div className="mt-5">
          <Callout
            tone="warn"
            action={
              <Button size="sm" variant="secondary" onClick={() => app.openUnlock(t('vault.unlockReason'))}>
                {t('status.unlockCta')}
              </Button>
            }
          >
            {t('registry.vaultLockedHint')}
          </Callout>
        </div>
      ) : null}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <label htmlFor="registry-search" className="sr-only">
            {t('registry.searchLabel')}
          </label>
          <input
            id="registry-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('registry.searchPlaceholder')}
            className="h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint transition-colors hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
        </div>
        <div className="sm:w-52">
          <label htmlFor="registry-category" className="sr-only">
            {t('registry.filterLabel')}
          </label>
          <select
            id="registry-category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm text-ink transition-colors hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          >
            <option value="all">{t('registry.filterAll')}</option>
            {categoriesInUse.map((cat) => (
              <option key={cat} value={cat}>
                {t(`category.${cat}`)}
              </option>
            ))}
          </select>
        </div>
        <p className="text-xs text-muted sm:ml-auto" aria-live="polite">
          {t('registry.countLabel', { count: filtered.length, total })}
        </p>
      </div>

      <div className="mt-5">
        {app.websitesLoading && total === 0 ? (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3" aria-busy="true" aria-label={t('common.loading')}>
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-52 animate-pulse rounded-2xl border border-line bg-surface" />
            ))}
          </div>
        ) : app.websitesError && total === 0 ? (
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
        ) : total === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-16 text-center">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-raised text-accent"
              aria-hidden="true"
            >
              <Plus className="h-5 w-5" />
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
              {t('registry.emptyAction')}
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-12 text-center">
            <p className="text-sm text-muted">{t('registry.noResults')}</p>
            <Button
              variant="ghost"
              size="sm"
              className="mt-3"
              onClick={() => {
                setQuery('');
                setCategory('all');
              }}
            >
              {t('registry.filterAll')}
            </Button>
          </div>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3" aria-label={t('registry.title')}>
            {filtered.map((detail) => {
              const account = detail.accounts[0];
              const session = detail.sessions.find((s) => s.accountId === account?.id);
              const savedProfile = Boolean(account?.hasSavedProfile);
              const pending = session?.availability === 'pending';
              const launchKey = `launch:${account?.id}`;
              const reauthKey = `reauth:${account?.id}`;
              const saveKey = `save:${account?.id}`;
              return (
                <li
                  key={detail.website.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
                >
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start gap-3.5">
                      <AccountAvatar
                        color={account?.color ?? 'blue'}
                        icon={account?.icon ?? 'letter'}
                        initial={account?.displayName || detail.website.name}
                        size="lg"
                      />
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-[15px] font-semibold text-ink" title={detail.website.name}>
                          {detail.website.name}
                        </h2>
                        <p className="mt-0.5 truncate font-mono text-[11.5px] text-muted" title={detail.website.normalizedOrigin}>
                          {detail.website.domain}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      <Badge tone="neutral">{t(`category.${detail.website.category}`)}</Badge>
                      <Badge tone="accent">{t(AUTH_SHORT_KEYS[detail.website.authenticationType])}</Badge>
                      {!detail.settings.enforceHttps ? <Badge tone="danger">HTTP</Badge> : null}
                      {savedProfile ? (
                        <Badge tone={session?.availability === 'unavailable' || session?.availability === 'expired' ? 'warn' : 'ok'}>
                          {pending
                            ? t('sessions.availability.pending')
                            : session?.availability === 'unavailable' || session?.availability === 'expired'
                              ? t('sessions.availability.unavailable')
                              : t('registry.profileSaved')}
                        </Badge>
                      ) : (
                        <Badge tone="outline">{t('registry.noProfile')}</Badge>
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2.5 border-t border-line pt-3.5">
                      {account ? (
                        <>
                          <AccountAvatar
                            color={account.color}
                            icon={account.icon}
                            initial={account.displayName}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-ink">{account.displayName}</p>
                            <p className="truncate text-[11.5px] text-muted">{account.usernameLabel}</p>
                          </div>
                          {detail.accounts.length > 1 ? (
                            <span className="ml-auto text-[11px] text-muted">
                              +{detail.accounts.length - 1}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-xs text-muted">{t('registry.noAccount')}</p>
                      )}
                    </div>

                    {session?.profileId ? (
                      <p className="mt-2 font-mono text-[11px] text-faint">
                        {t('sessions.profileValue', { id: shortId(session.profileId) })}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-raised/40 px-4 py-3">
                    {account ? (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          aria-label={`${t('registry.launch')} — ${detail.website.name}`}
                          loading={busyKey === launchKey}
                          disabled={Boolean(busyKey) && busyKey !== launchKey}
                          onClick={() => void launch(detail, account.id, launchKey)}
                          icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          {t('registry.launch')}
                        </Button>
                        {pending && detail.website.authenticationType === 'browser_session' ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`${t('registry.saveProfile')} — ${detail.website.name}`}
                            loading={busyKey === saveKey}
                            disabled={Boolean(busyKey) && busyKey !== saveKey}
                            onClick={() => void saveProfile(detail, account.id, saveKey)}
                          >
                            {t('registry.saveProfile')}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`${t('registry.reauth')} — ${detail.website.name}`}
                            loading={busyKey === reauthKey}
                            disabled={Boolean(busyKey) && busyKey !== reauthKey}
                            onClick={() =>
                              void reauth(detail, account.id, detail.website.authenticationType, reauthKey)
                            }
                          >
                            {t('registry.reauth')}
                          </Button>
                        )}
                      </>
                    ) : null}
                    <div className="ml-auto flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`${t('registry.edit')} — ${detail.website.name}`}
                        onClick={() => onNavigate({ name: 'add', editId: detail.website.id })}
                      >
                        {t('registry.edit')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`${t('registry.delete')} — ${detail.website.name}`}
                        className="text-muted hover:text-danger"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(detail);
                        }}
                      >
                        {t('registry.delete')}
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title={t('registry.deleteTitle', { name: deleteTarget?.website.name ?? '' })}
        description={t('registry.deleteBody')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={() => void confirmDelete()}
            >
              {deleting ? t('registry.deleting') : t('registry.deleteConfirm')}
            </Button>
          </>
        }
      >
        {deleteTarget ? (
          <div className={cn('flex flex-col gap-3')}>
            <div className="flex items-center gap-3 rounded-xl border border-line bg-bg/50 p-3.5">
              <AccountAvatar
                color={deleteTarget.accounts[0]?.color ?? 'blue'}
                icon={deleteTarget.accounts[0]?.icon ?? 'letter'}
                initial={deleteTarget.accounts[0]?.displayName || deleteTarget.website.name}
                size="md"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">{deleteTarget.website.name}</p>
                <p className="truncate font-mono text-[12px] text-muted">{deleteTarget.website.normalizedOrigin}</p>
              </div>
            </div>
            {deleteError ? <Callout tone="danger">{deleteError}</Callout> : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
