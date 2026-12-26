import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { X } from 'lucide-react';
import { useI18n } from '../i18n';
import { api, isTauriRuntime, normalizeAppError } from '../lib/api';
import type {
  AppError,
  AppStatus,
  AuthSession,
  LaunchResult,
  SessionStatus,
  WebsiteDetail,
} from '../lib/types';

export type ToastTone = 'ok' | 'danger' | 'warn' | 'info';

export interface ToastMessage {
  id: number;
  tone: ToastTone;
  text: string;
}

export interface AppContextValue {
  runtimeAvailable: boolean;
  status: AppStatus | null;
  statusLoading: boolean;
  statusError: AppError | null;
  websites: WebsiteDetail[];
  websitesLoading: boolean;
  websitesError: AppError | null;
  refreshStatus: () => Promise<void>;
  refreshWebsites: () => Promise<void>;
  refreshAll: () => Promise<void>;
  unlockDialogOpen: boolean;
  unlockReason?: string;
  openUnlock: (reason?: string) => void;
  closeUnlock: () => void;
  toast: ToastMessage | null;
  notify: (tone: ToastTone, text: string) => void;
  dismissToast: () => void;
  launch: (accountId: string) => Promise<LaunchResult>;
  beginAuth: (accountId: string) => Promise<AuthSession>;
  saveProfile: (accountId: string) => Promise<SessionStatus>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<AppError | null>(null);
  const [websites, setWebsites] = useState<WebsiteDetail[]>([]);
  const [websitesLoading, setWebsitesLoading] = useState(true);
  const [websitesError, setWebsitesError] = useState<AppError | null>(null);
  const [unlockDialogOpen, setUnlockDialogOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<number | null>(null);
  const toastCounter = useRef(0);
  const runtimeAvailable = isTauriRuntime();

  const refreshStatus = useCallback(async () => {
    try {
      const next = await api.appStatus();
      setStatus(next);
      setStatusError(null);
    } catch (error) {
      setStatusError(normalizeAppError(error));
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const refreshWebsites = useCallback(async () => {
    try {
      const list = await api.listWebsites();
      setWebsites(list);
      setWebsitesError(null);
    } catch (error) {
      setWebsitesError(normalizeAppError(error));
    } finally {
      setWebsitesLoading(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshStatus(), refreshWebsites()]);
  }, [refreshStatus, refreshWebsites]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    let cancelled = false;
    if (!runtimeAvailable) return;
    listen('state-changed', () => {
      void refreshAll();
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {
        // Event bridge unavailable — polling on focus still refreshes state.
      });
    const onFocus = () => {
      void refreshAll();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      unlisten?.();
      window.removeEventListener('focus', onFocus);
    };
  }, [runtimeAvailable, refreshAll]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const openUnlock = useCallback((reason?: string) => {
    setUnlockReason(reason);
    setUnlockDialogOpen(true);
  }, []);

  const closeUnlock = useCallback(() => setUnlockDialogOpen(false), []);

  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  const notify = useCallback((tone: ToastTone, text: string) => {
    toastCounter.current += 1;
    setToast({ id: toastCounter.current, tone, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5200);
  }, []);

  const launch = useCallback(
    async (accountId: string) => {
      const result = await api.launchWebsite(accountId);
      await refreshAll();
      return result;
    },
    [refreshAll],
  );

  const beginAuth = useCallback(
    async (accountId: string) => {
      const result = await api.beginWebsiteAuthentication(accountId);
      await refreshAll();
      return result;
    },
    [refreshAll],
  );

  const saveProfile = useCallback(
    async (accountId: string) => {
      const result = await api.saveAuthenticatedProfile(accountId);
      await refreshAll();
      return result;
    },
    [refreshAll],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      runtimeAvailable,
      status,
      statusLoading,
      statusError,
      websites,
      websitesLoading,
      websitesError,
      refreshStatus,
      refreshWebsites,
      refreshAll,
      unlockDialogOpen,
      unlockReason,
      openUnlock,
      closeUnlock,
      toast,
      notify,
      dismissToast,
      launch,
      beginAuth,
      saveProfile,
    }),
    [
      runtimeAvailable,
      status,
      statusLoading,
      statusError,
      websites,
      websitesLoading,
      websitesError,
      refreshStatus,
      refreshWebsites,
      refreshAll,
      unlockDialogOpen,
      unlockReason,
      openUnlock,
      closeUnlock,
      toast,
      notify,
      dismissToast,
      launch,
      beginAuth,
      saveProfile,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <ToastViewport />
    </AppContext.Provider>
  );
}

function ToastViewport() {
  const app = useApp();
  const { t } = useI18n();
  if (!app.toast) return null;
  const tone = app.toast.tone;
  return (
    <div
      key={app.toast.id}
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live={tone === 'danger' ? 'assertive' : 'polite'}
      className="enter fixed bottom-5 right-5 z-[60] flex max-w-[380px] items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-pop"
    >
      <span
        className={
          'mt-0.5 h-2 w-2 shrink-0 rounded-full ' +
          (tone === 'ok'
            ? 'bg-ok'
            : tone === 'danger'
              ? 'bg-danger'
              : tone === 'warn'
                ? 'bg-warn'
                : 'bg-accent')
        }
        aria-hidden="true"
      />
      <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink">{app.toast.text}</p>
      <button
        type="button"
        onClick={app.dismissToast}
        aria-label={t('common.dismiss')}
        title={t('common.dismiss')}
        className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
