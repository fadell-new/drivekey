import { useCallback, useEffect, useState } from 'react';
import {
  Clock3,
  Globe2,
  Languages,
  LayoutDashboard,
  LibraryBig,
  LockKeyhole,
  Menu,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Usb,
  X,
} from 'lucide-react';
import { useI18n, type I18nKey } from './i18n';
import { api, isTauriRuntime } from './lib/api';
import { codeText, errorText } from './lib/errors';
import type { Route } from './lib/routes';
import { useApp } from './state/AppContext';
import { AddWebsitePage } from './features/add-website/AddWebsitePage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { RegistryPage } from './features/registry/RegistryPage';
import { SecurityPage } from './features/security/SecurityPage';
import { SessionsPage } from './features/sessions/SessionsPage';
import { VaultPage } from './features/vault/VaultPage';
import { UnlockDialog } from './features/vault/UnlockDialog';
import { Button, Callout, IconButton, Modal, Spinner, cn } from './components/ui';

type Theme = 'dark' | 'light';

const THEME_KEY = 'usbkey.theme';

function detectTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // ignore storage failures
  }
  return 'dark';
}

function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="rgb(var(--c-accent-strong))" />
      <path
        d="M16 5.5 25 9v7.2c0 5-3.6 9.4-9 11.3-5.4-1.9-9-6.3-9-11.3V9l9-3.5Z"
        fill="#ffffff"
        fillOpacity="0.96"
      />
      <circle cx="16" cy="14.2" r="2.6" fill="rgb(var(--c-accent-strong))" />
      <path d="M14.7 15.7h2.6l1 5.1h-4.6l1-5.1Z" fill="rgb(var(--c-accent-strong))" />
    </svg>
  );
}

const NAV_ITEMS: Array<{
  route: Route['name'];
  labelKey: I18nKey;
  icon: typeof LayoutDashboard;
}> = [
  { route: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
  { route: 'add', labelKey: 'nav.addWebsite', icon: Globe2 },
  { route: 'registry', labelKey: 'nav.registry', icon: LibraryBig },
  { route: 'sessions', labelKey: 'nav.sessions', icon: Clock3 },
  { route: 'vault', labelKey: 'nav.vault', icon: LockKeyhole },
  { route: 'security', labelKey: 'nav.security', icon: ShieldCheck },
];

const PAGE_TITLE_KEYS: Record<Route['name'], I18nKey> = {
  dashboard: 'nav.dashboard',
  add: 'nav.addWebsite',
  registry: 'nav.registry',
  sessions: 'nav.sessions',
  vault: 'nav.vault',
  security: 'nav.security',
};

export default function App() {
  const { t, lang, setLang } = useI18n();
  const app = useApp();
  const [theme, setTheme] = useState<Theme>(detectTheme);
  const [route, setRoute] = useState<Route>({ name: 'dashboard' });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const [emergencyConfirmOpen, setEmergencyConfirmOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    document.title = `${t(PAGE_TITLE_KEYS[route.name])} — USB KEY`;
  }, [route.name, t]);

  const navigate = useCallback((next: Route) => {
    setRoute(next);
    setMobileNavOpen(false);
    window.setTimeout(() => {
      document.getElementById('main-scroll')?.scrollTo({ top: 0 });
    }, 0);
  }, []);

  async function handleEmergencyLock() {
    if (emergencyBusy) return;
    setEmergencyBusy(true);
    try {
      await api.emergencyLock();
      await app.refreshAll();
      app.notify('ok', t('vault.emergencyToast'));
    } catch (error) {
      const err = error as { code?: string; message?: string };
      app.notify('danger', codeText(t, err.code ?? 'unknown', err.message));
    } finally {
      setEmergencyBusy(false);
      setEmergencyConfirmOpen(false);
    }
  }

  const previewMode =
    typeof window !== 'undefined' && (window as unknown as { __USBKEY_PREVIEW__?: boolean }).__USBKEY_PREVIEW__ === true;
  const desktopRuntime = isTauriRuntime();

  const vault = app.status?.vault ?? null;
  const usb = app.status?.usb ?? null;
  const browser = app.status?.browser ?? null;

  // Tri-state USB display: never show a green "Connected" before status has loaded.
  const usbState: 'connected' | 'disconnected' | 'unknown' = !usb
    ? 'unknown'
    : usb.connected
      ? 'connected'
      : 'disconnected';
  const usbLabel =
    usbState === 'connected'
      ? t('status.connected')
      : usbState === 'disconnected'
        ? t('status.disconnected')
        : app.statusLoading
          ? t('common.loading')
          : t('common.notAvailable');

  const vaultLabel = !vault
    ? t('common.notAvailable')
    : vault.emergencyLocked
      ? t('status.emergencyLocked')
      : !vault.initialized
        ? t('status.notSetUp')
        : vault.unlocked
          ? t('status.unlocked')
          : t('status.locked');
  const vaultTone = !vault
    ? 'neutral'
    : vault.emergencyLocked
      ? 'danger'
      : vault.initialized && vault.unlocked
        ? 'ok'
        : 'warn';

  function handleVaultPill() {
    if (!vault) {
      navigate({ name: 'vault' });
      return;
    }
    if (!vault.initialized || !vault.unlocked) {
      app.openUnlock(t('vault.unlockReason'));
    } else {
      navigate({ name: 'vault' });
    }
  }

  const editDetail = route.name === 'add' && route.editId
    ? app.websites.find((w) => w.website.id === route.editId) ?? null
    : null;

  return (
    <div className="flex h-full overflow-hidden bg-bg text-ink">
      <a
        href="#main-scroll"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:text-ink focus:shadow-pop"
      >
        {t('topbar.skipToMain')}
      </a>

      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/55 lg:hidden"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}

      <aside
        id="app-sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-[248px] shrink-0 flex-col border-r border-line bg-surface transition-transform duration-200 ease-out lg:static lg:translate-x-0',
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label={t('nav.aria')}
      >
        <div className="flex h-14 items-center gap-3 border-b border-line px-4">
          <BrandMark />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold leading-none tracking-[-0.01em] text-ink">
              {t('app.name')}
            </p>
            <p className="mt-1 text-[11px] leading-none text-muted">{t('app.tagline')}</p>
          </div>
          <IconButton
            label={t('common.close')}
            size="sm"
            className="lg:hidden"
            onClick={() => setMobileNavOpen(false)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label={t('nav.aria')}>
          <p className="px-2 pb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">
            {t('nav.groupWorkspace')}
          </p>
          <ul className="flex flex-col gap-0.5">
            {NAV_ITEMS.slice(0, 4).map((item) => {
              const active = route.name === item.route;
              const Icon = item.icon;
              return (
                <li key={item.route}>
                  <button
                    type="button"
                    onClick={() => navigate({ name: item.route } as Route)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                      active
                        ? 'bg-accent-soft text-ink shadow-[0_0_0_1px_rgb(var(--c-accent)/0.22)_inset]'
                        : 'text-muted hover:bg-raised hover:text-ink',
                    )}
                  >
                    <Icon
                      className={cn('h-4 w-4 shrink-0', active ? 'text-accent' : 'text-faint')}
                      aria-hidden="true"
                    />
                    <span className="flex-1 truncate text-left">{t(item.labelKey)}</span>
                    {item.route === 'registry' && app.websites.length > 0 ? (
                      <span className="tabular text-[11px] text-faint">{app.websites.length}</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="px-2 pb-2 pt-5 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">
            {t('nav.groupVault')}
          </p>
          <ul className="flex flex-col gap-0.5">
            {NAV_ITEMS.slice(4).map((item) => {
              const active = route.name === item.route;
              const Icon = item.icon;
              return (
                <li key={item.route}>
                  <button
                    type="button"
                    onClick={() => navigate({ name: item.route } as Route)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                      active
                        ? 'bg-accent-soft text-ink shadow-[0_0_0_1px_rgb(var(--c-accent)/0.22)_inset]'
                        : 'text-muted hover:bg-raised hover:text-ink',
                    )}
                  >
                    <Icon
                      className={cn('h-4 w-4 shrink-0', active ? 'text-accent' : 'text-faint')}
                      aria-hidden="true"
                    />
                    <span className="flex-1 truncate text-left">{t(item.labelKey)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-line p-3">
          <div className="rounded-xl border border-line bg-bg/50 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <Usb
                className={cn(
                  'h-3.5 w-3.5 shrink-0',
                  usbState === 'disconnected'
                    ? 'text-danger'
                    : usbState === 'unknown'
                      ? 'text-faint'
                      : 'text-muted',
                )}
                aria-hidden="true"
              />
              <span className="text-muted">{t('status.usb')}</span>
              <span
                className={cn(
                  'ml-auto inline-flex items-center gap-1.5 font-medium',
                  usbState === 'disconnected'
                    ? 'text-danger'
                    : usbState === 'unknown'
                      ? 'text-muted'
                      : 'text-ink',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    usbState === 'disconnected'
                      ? 'bg-danger'
                      : usbState === 'unknown'
                        ? 'bg-faint'
                        : 'bg-ok',
                  )}
                  aria-hidden="true"
                />
                {usbLabel}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs">
              <LockKeyhole
                className={cn(
                  'h-3.5 w-3.5 shrink-0',
                  vaultTone === 'ok' ? 'text-ok' : vaultTone === 'danger' ? 'text-danger' : 'text-warn',
                )}
                aria-hidden="true"
              />
              <span className="text-muted">{t('status.vault')}</span>
              <span
                className={cn(
                  'ml-auto inline-flex items-center gap-1.5 font-medium',
                  vaultTone === 'ok'
                    ? 'text-ok'
                    : vaultTone === 'danger'
                      ? 'text-danger'
                      : 'text-warn',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    vaultTone === 'ok'
                      ? 'bg-ok'
                      : vaultTone === 'danger'
                        ? 'bg-danger'
                        : 'bg-warn',
                  )}
                  aria-hidden="true"
                />
                {vaultLabel}
              </span>
            </div>
            {vault && (!vault.initialized || !vault.unlocked) ? (
              <button
                type="button"
                onClick={handleVaultPill}
                className="mt-2.5 w-full rounded-lg border border-line-strong bg-raised px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent/50 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {!vault.initialized ? t('status.setUpCta') : t('status.unlockCta')}
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-bg/90 px-4 backdrop-blur-sm lg:px-6">
          <IconButton
            label={t('topbar.menu')}
            className="lg:hidden"
            onClick={() => setMobileNavOpen(true)}
            aria-controls="app-sidebar"
            aria-expanded={mobileNavOpen}
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </IconButton>

          <div className="hidden min-w-0 items-center gap-2 text-xs text-muted md:flex">
            {browser ? (
              <>
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    browser.available ? 'bg-ok' : 'bg-warn',
                  )}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {t('status.browser')}:{' '}
                  {browser.available
                    ? t('status.browserReady', { name: browser.name ?? 'Chromium' })
                    : t('status.browserMissing')}
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-2">
                <Spinner />
                {t('common.loading')}
              </span>
            )}
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleVaultPill}
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                vaultTone === 'ok'
                  ? 'border-ok/25 bg-ok-soft text-ok hover:border-ok/40'
                  : vaultTone === 'danger'
                    ? 'border-danger/30 bg-danger-soft text-danger hover:border-danger/50'
                    : 'border-warn/30 bg-warn-soft text-warn hover:border-warn/50',
              )}
              title={vaultLabel}
            >
              <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('status.vault')}</span>
              <span>{vaultLabel}</span>
            </button>

            <span
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-medium',
                usbState === 'disconnected'
                  ? 'border-danger/30 bg-danger-soft text-danger'
                  : usbState === 'unknown'
                    ? 'border-line bg-surface text-muted'
                    : 'border-line bg-surface text-muted',
              )}
              title={usbLabel}
            >
              <Usb
                className={cn('h-3.5 w-3.5', usbState === 'disconnected' ? 'text-danger' : 'text-muted')}
                aria-hidden="true"
              />
              <span className="hidden md:inline">{t('status.usb')}</span>
              <span
                className={
                  usbState === 'disconnected'
                    ? 'text-danger'
                    : usbState === 'unknown'
                      ? 'text-muted'
                      : 'text-ink'
                }
              >
                {usbLabel}
              </span>
            </span>

            <IconButton
              label={t('topbar.language')}
              onClick={() => setLang(lang === 'en' ? 'th' : 'en')}
              title={t('topbar.language')}
            >
              <Languages className="h-4 w-4" aria-hidden="true" />
            </IconButton>

            <IconButton
              label={theme === 'dark' ? t('topbar.themeToLight') : t('topbar.themeToDark')}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title={theme === 'dark' ? t('topbar.themeToLight') : t('topbar.themeToDark')}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </IconButton>

            <Button
              variant="danger"
              size="sm"
              onClick={() => setEmergencyConfirmOpen(true)}
              icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
              title={t('vault.actions.emergencyDesc')}
              className="ml-1"
            >
              <span className="hidden md:inline">{t('topbar.emergency')}</span>
            </Button>
          </div>
        </header>

        <main id="main-scroll" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto focus:outline-none">
          {desktopRuntime && app.statusError && !app.status ? (
            <div className="mx-auto w-full max-w-[1440px] px-6 pt-5 lg:px-8">
              <Callout
                tone="danger"
                title={t('banner.statusErrorTitle')}
                role="alert"
                action={
                  <Button size="sm" variant="secondary" onClick={() => void app.refreshAll()}>
                    {t('common.retry')}
                  </Button>
                }
              >
                {errorText(t, app.statusError)}
              </Callout>
            </div>
          ) : null}

          {!desktopRuntime && !previewMode ? (
            <div className="mx-auto w-full max-w-[1440px] px-6 pt-5 lg:px-8">
              <Callout tone="danger" title={t('runtime.title')}>
                {t('runtime.body')}
              </Callout>
            </div>
          ) : null}

          {previewMode ? (
            <div className="mx-auto w-full max-w-[1440px] px-6 pt-5 lg:px-8">
              <Callout tone="warn" title={t('banner.previewTitle')}>
                {t('banner.previewBody')}
              </Callout>
            </div>
          ) : null}

          {usb?.connected === false ? (
            <div className="mx-auto w-full max-w-[1440px] px-6 pt-5 lg:px-8">
              <Callout tone="danger" title={t('banner.usbTitle')} role="alert">
                {t('banner.usbBody')}
              </Callout>
            </div>
          ) : null}

          {vault?.emergencyLocked ? (
            <div className="mx-auto w-full max-w-[1440px] px-6 pt-5 lg:px-8">
              <Callout
                tone="danger"
                title={t('banner.emergencyTitle')}
                role="alert"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => app.openUnlock(t('vault.unlockReason'))}
                  >
                    {t('status.unlockCta')}
                  </Button>
                }
              >
                {t('banner.emergencyBody')}
              </Callout>
            </div>
          ) : null}

          {route.name === 'dashboard' ? <DashboardPage onNavigate={navigate} /> : null}
          {route.name === 'add' ? (
            route.editId ? (
              app.websitesLoading && !editDetail ? (
                <div className="flex justify-center px-6 py-20">
                  <Spinner label={t('common.loading')} />
                </div>
              ) : editDetail ? (
                <AddWebsitePage key={editDetail.website.id} editDetail={editDetail} onNavigate={navigate} />
              ) : (
                <div className="enter mx-auto w-full max-w-[640px] px-6 py-16">
                  <Callout
                    tone="warn"
                    action={
                      <Button size="sm" variant="secondary" onClick={() => navigate({ name: 'registry' })}>
                        {t('registry.title')}
                      </Button>
                    }
                  >
                    {t('errors.website_not_found')}
                  </Callout>
                </div>
              )
            ) : (
              <AddWebsitePage key="new" onNavigate={navigate} />
            )
          ) : null}
          {route.name === 'registry' ? <RegistryPage onNavigate={navigate} /> : null}
          {route.name === 'sessions' ? <SessionsPage onNavigate={navigate} /> : null}
          {route.name === 'vault' ? <VaultPage /> : null}
          {route.name === 'security' ? <SecurityPage /> : null}
        </main>
      </div>

      <Modal
        open={emergencyConfirmOpen}
        onClose={() => {
          if (!emergencyBusy) setEmergencyConfirmOpen(false);
        }}
        title={t('vault.emergencyConfirmTitle')}
        description={t('vault.emergencyConfirmBody')}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setEmergencyConfirmOpen(false)}
              disabled={emergencyBusy}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={emergencyBusy}
              onClick={() => void handleEmergencyLock()}
            >
              {t('vault.emergencyConfirm')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted">{t('vault.actions.emergencyDesc')}</p>
      </Modal>

      <UnlockDialog />
    </div>
  );
}
