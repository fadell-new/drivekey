import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Info,
  KeyRound,
  Lock,
  LockKeyhole,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { codeText, errorText } from '../../lib/errors';
import { useApp } from '../../state/AppContext';
import { Button, Callout, Modal, Spinner, cn } from '../../components/ui';
import { VaultForm } from './VaultForm';

type ConfirmAction = 'emergency' | 'clear';

export function VaultPage() {
  const { t } = useI18n();
  const app = useApp();
  const vault = app.status?.vault ?? null;
  const [busy, setBusy] = useState<'lock' | 'emergency' | 'clear' | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  const stats = (() => {
    const websites = app.websites.length;
    const accounts = app.websites.reduce((sum, w) => sum + w.accounts.length, 0);
    const credentials = app.websites.reduce(
      (sum, w) => sum + w.accounts.filter((a) => a.credentialStored).length,
      0,
    );
    const profiles = app.websites.reduce(
      (sum, w) => sum + w.accounts.filter((a) => a.hasSavedProfile).length,
      0,
    );
    return { websites, accounts, credentials, profiles };
  })();

  async function runAction(
    key: 'lock' | 'emergency' | 'clear',
    action: () => Promise<string>,
  ) {
    if (busy) return;
    setBusy(key);
    try {
      const message = await action();
      app.notify('ok', message);
      await app.refreshAll();
    } catch (error) {
      const err = error as { code?: string; message?: string };
      app.notify('danger', codeText(t, err.code ?? 'unknown', err.message));
    } finally {
      setBusy(null);
      setConfirmAction(null);
    }
  }

  async function confirmDestructive() {
    if (confirmAction === 'emergency') {
      await runAction('emergency', async () => {
        await api.emergencyLock();
        return t('vault.emergencyToast');
      });
    } else if (confirmAction === 'clear') {
      await runAction('clear', async () => {
        const result = await api.clearTemporaryWorkspaces();
        return t('vault.actions.cleared', { count: result.cleared });
      });
    }
  }

  if (app.statusLoading && !vault) {
    return (
      <div className="flex justify-center px-6 py-20">
        <Spinner label={t('common.loading')} />
      </div>
    );
  }

  if (!vault) {
    return (
      <div className="enter mx-auto w-full max-w-[1280px] px-6 py-6 lg:px-8 lg:py-8">
        <PageHeading />
        <div className="mt-5 max-w-[640px]">
          <Callout
            tone="danger"
            action={
              <Button size="sm" variant="secondary" onClick={() => void app.refreshAll()}>
                {t('common.retry')}
              </Button>
            }
          >
            {app.statusError
              ? errorText(t, app.statusError)
              : t('banner.desktopBody')}
          </Callout>
        </div>
      </div>
    );
  }

  if (!vault.initialized || !vault.unlocked) {
    const emergency = vault.emergencyLocked;
    const setup = !vault.initialized;
    return (
      <div className="enter mx-auto w-full max-w-[1280px] px-6 py-6 lg:px-8 lg:py-8">
        <PageHeading />
        <div className="mx-auto mt-8 max-w-[540px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="px-6 pb-6 pt-7 sm:px-7">
            <div
              className={cn(
                'flex h-11 w-11 items-center justify-center rounded-xl border',
                emergency
                  ? 'border-danger/30 bg-danger-soft text-danger'
                  : 'border-accent/25 bg-accent-soft text-accent',
              )}
              aria-hidden="true"
            >
              {emergency ? <AlertTriangle className="h-5 w-5" /> : <LockKeyhole className="h-5 w-5" />}
            </div>
            <h2 className="mt-4 text-xl font-semibold tracking-[-0.01em] text-ink">
              {setup
                ? t('vault.setupHeading')
                : emergency
                  ? t('vault.emergencyHeading')
                  : t('vault.unlockHeading')}
            </h2>
            <p className="mt-1.5 max-w-[54ch] text-[13px] leading-relaxed text-muted">
              {setup
                ? t('vault.setupBody')
                : emergency
                  ? t('vault.emergencyBody')
                  : t('vault.unlockBody')}
            </p>
            {emergency ? (
              <div className="mt-4">
                <Callout tone="danger">{t('vault.emergencyNotice')}</Callout>
              </div>
            ) : null}
            <div className="mt-5">
              <VaultForm
                mode={setup ? 'setup' : 'unlock'}
                onSuccess={() => {
                  void app.refreshAll();
                  app.notify('ok', t(setup ? 'vault.initializedToast' : 'vault.unlockedToast'));
                }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const kdfLine = t('vault.crypto.kdfValue', {
    memory: vault.memoryKib ?? 0,
    t: vault.timeCost ?? 0,
    p: vault.parallelism ?? 0,
  });

  return (
    <div className="enter mx-auto w-full max-w-[1280px] px-6 py-6 lg:px-8 lg:py-8">
      <PageHeading />

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <section
            className="grid grid-cols-2 divide-line rounded-2xl border border-line bg-surface shadow-card sm:grid-cols-4 sm:divide-x"
            aria-label={t('vault.title')}
          >
            {[
              { label: t('vault.stats.websites'), value: stats.websites },
              { label: t('vault.stats.accounts'), value: stats.accounts },
              { label: t('vault.stats.credentials'), value: stats.credentials },
              { label: t('vault.stats.profiles'), value: stats.profiles },
            ].map((item) => (
              <div key={item.label} className="px-5 py-4">
                <p className="text-xs text-muted">{item.label}</p>
                <p className="tabular mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-ink">
                  {item.value}
                </p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6" aria-labelledby="vault-crypto-title">
            <h2 id="vault-crypto-title" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <KeyRound className="h-4 w-4 text-accent" aria-hidden="true" />
              {t('vault.crypto.title')}
            </h2>
            <dl className="mt-4 divide-y divide-line text-[13px]">
              <div className="grid gap-1 py-3 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4">
                <dt className="text-muted">{t('vault.crypto.kdf')}</dt>
                <dd className="text-ink">{kdfLine}</dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4">
                <dt className="text-muted">{t('vault.crypto.cipher')}</dt>
                <dd className="text-ink">{t('vault.crypto.cipherValue')}</dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4">
                <dt className="text-muted">{t('vault.crypto.key')}</dt>
                <dd className="text-ink">{t('vault.crypto.keyValue')}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6" aria-labelledby="vault-limits-title">
            <h2 id="vault-limits-title" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
              {t('vault.limits.title')}
            </h2>
            <ul className="mt-4 flex flex-col gap-3">
              <li className="flex items-start gap-2.5 text-[13px] leading-relaxed text-ink">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
                <span>{t('vault.limits.item1')}</span>
              </li>
              {(['vault.limits.item2', 'vault.limits.item3', 'vault.limits.item4'] as const).map((key) => (
                <li key={key} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-faint" aria-hidden="true" />
                  <span>{t(key, { seconds: 30 })}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="flex flex-col gap-5">
          <section className="rounded-2xl border border-line bg-surface p-5 shadow-card" aria-labelledby="vault-actions-title">
            <h2 id="vault-actions-title" className="text-[15px] font-semibold text-ink">
              {t('vault.actions.title')}
            </h2>
            <div className="mt-4 flex flex-col gap-2.5">
              <Button
                variant="secondary"
                loading={busy === 'lock'}
                disabled={Boolean(busy) && busy !== 'lock'}
                onClick={() =>
                  void runAction('lock', async () => {
                    await api.vaultLock();
                    return t('vault.lockedToast');
                  })
                }
                icon={<Lock className="h-4 w-4" aria-hidden="true" />}
                className="w-full justify-start"
              >
                {t('vault.actions.lock')}
              </Button>
              <Button
                variant="danger"
                disabled={Boolean(busy)}
                onClick={() => setConfirmAction('emergency')}
                icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
                className="w-full justify-start"
              >
                {t('vault.actions.emergency')}
              </Button>
              <p className="text-xs leading-relaxed text-muted">{t('vault.actions.emergencyDesc')}</p>
              <div className="my-1 border-t border-line" />
              <Button
                variant="secondary"
                disabled={Boolean(busy)}
                onClick={() => setConfirmAction('clear')}
                icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                className="w-full justify-start"
              >
                {t('vault.actions.clearWorkspaces')}
              </Button>
              <p className="text-xs leading-relaxed text-muted">
                {t('vault.actions.clearWorkspacesDesc')}
              </p>
            </div>
          </section>

          <section className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ok/25 bg-ok-soft text-ok"
              aria-hidden="true"
            >
              <Database className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-medium text-ink">{t('vault.recovery.title')}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">{t('vault.recovery.body')}</p>
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={confirmAction !== null}
        onClose={() => {
          if (!busy) setConfirmAction(null);
        }}
        title={
          confirmAction === 'emergency'
            ? t('vault.emergencyConfirmTitle')
            : t('vault.clearConfirmTitle')
        }
        description={
          confirmAction === 'emergency'
            ? t('vault.emergencyConfirmBody')
            : t('vault.clearConfirmBody')
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmAction(null)} disabled={Boolean(busy)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={confirmAction === 'emergency' ? 'danger' : 'secondary'}
              loading={busy === 'emergency' || busy === 'clear'}
              onClick={() => void confirmDestructive()}
            >
              {confirmAction === 'emergency' ? t('vault.emergencyConfirm') : t('vault.clearConfirm')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted">
          {confirmAction === 'emergency'
            ? t('vault.actions.emergencyDesc')
            : t('vault.actions.clearWorkspacesDesc')}
        </p>
      </Modal>
    </div>
  );
}

function PageHeading() {
  const { t } = useI18n();
  return (
    <div>
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
        {t('vault.title')}
      </h1>
      <p className="mt-1.5 max-w-[66ch] text-sm leading-relaxed text-muted">{t('vault.subtitle')}</p>
    </div>
  );
}
