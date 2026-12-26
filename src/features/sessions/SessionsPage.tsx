import { useState, type FormEvent } from 'react';
import { Copy, ExternalLink, Plus, Save, UserX } from 'lucide-react';
import { useI18n } from '../../i18n';
import { api, normalizeAppError } from '../../lib/api';
import { codeText, errorText } from '../../lib/errors';
import { formatDateTime, shortId } from '../../lib/format';
import type { Route } from '../../lib/routes';
import type { AccountView, AppError, SessionAvailability, WebsiteDetail } from '../../lib/types';
import { useApp } from '../../state/AppContext';
import {
  AccountAvatar,
  Badge,
  Button,
  Callout,
  Field,
  Modal,
  TextInput,
} from '../../components/ui';

export const AVAILABILITY_TONE: Record<SessionAvailability, 'neutral' | 'accent' | 'ok' | 'warn'> = {
  unknown: 'neutral',
  pending: 'accent',
  available: 'ok',
  unavailable: 'warn',
  expired: 'warn',
};

export interface SessionRow {
  detail: WebsiteDetail;
  account: AccountView;
  session: WebsiteDetail['sessions'][number] | undefined;
}

export function collectSessionRows(websites: WebsiteDetail[]): SessionRow[] {
  const rows: SessionRow[] = [];
  for (const detail of websites) {
    for (const account of detail.accounts) {
      rows.push({
        detail,
        account,
        session: detail.sessions.find((item) => item.accountId === account.id),
      });
    }
  }
  return rows;
}

export function SessionsPage({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const { t, lang } = useI18n();
  const app = useApp();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copyTarget, setCopyTarget] = useState<SessionRow | null>(null);
  const [copyPassword, setCopyPassword] = useState('');
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<AppError | null>(null);
  const rows = collectSessionRows(app.websites);
  const pendingRows = rows.filter(
    (row) => row.account.authenticationType === 'browser_session' && row.session?.availability === 'pending',
  );

  function contextLabel(row: SessionRow, label: string): string {
    return `${label} — ${row.account.displayName} (${row.detail.website.name})`;
  }

  async function handleError(error: unknown) {
    const err = normalizeAppError(error);
    app.notify('danger', codeText(t, err.code, err.message));
    if (err.code === 'vault_locked') app.openUnlock(t('vault.unlockReason'));
  }

  async function run(key: string, action: () => Promise<void>) {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await action();
    } catch (error) {
      await handleError(error);
    } finally {
      setBusyKey(null);
    }
  }

  async function launch(row: SessionRow) {
    await run(`launch:${row.account.id}`, async () => {
      await app.launch(row.account.id);
      app.notify('ok', t('sessions.launchedToast', { name: row.detail.website.name }));
    });
  }

  async function reauth(row: SessionRow) {
    await run(`reauth:${row.account.id}`, async () => {
      await app.beginAuth(row.account.id);
      app.notify('ok', t('sessions.reauthToast', { name: row.detail.website.name }));
    });
  }

  async function save(row: SessionRow) {
    await run(`save:${row.account.id}`, async () => {
      await app.saveProfile(row.account.id);
      app.notify('ok', t('sessions.savedToast', { name: row.detail.website.name }));
    });
  }

  async function markUnavailable(row: SessionRow) {
    await run(`unavailable:${row.account.id}`, async () => {
      await api.markSessionUnavailable(row.account.id);
      await app.refreshAll();
      app.notify('ok', t('sessions.markedToast', { name: row.detail.website.name }));
    });
  }

  function openCopyDialog(row: SessionRow) {
    setCopyError(null);
    setCopyPassword('');
    setCopyTarget(row);
  }

  function closeCopyDialog() {
    if (copyBusy) return;
    setCopyTarget(null);
    setCopyPassword('');
    setCopyError(null);
  }

  async function submitCopy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!copyTarget || copyBusy) return;
    if (!copyPassword) {
      setCopyError({
        code: 'reauth_required',
        message: 'Re-enter your master password to authorise this credential hand-off.',
      });
      return;
    }
    setCopyBusy(true);
    setCopyError(null);
    try {
      await api.copyCredentialToClipboard({
        accountId: copyTarget.account.id,
        targetOrigin: copyTarget.detail.website.normalizedOrigin,
        masterPassword: copyPassword,
      });
      setCopyBusy(false);
      setCopyTarget(null);
      setCopyPassword('');
      app.notify('ok', t('sessions.copySuccess'));
    } catch (error) {
      setCopyError(normalizeAppError(error));
      setCopyBusy(false);
    }
  }

  return (
    <div className="enter mx-auto w-full max-w-[1280px] px-6 py-6 lg:px-8 lg:py-8">
      <div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
          {t('sessions.title')}
        </h1>
        <p className="mt-1.5 max-w-[68ch] text-sm leading-relaxed text-muted">
          {t('sessions.subtitle')}
        </p>
      </div>

      <div className="mt-5">
        <Callout tone="info">{t('sessions.disclaimer')}</Callout>
      </div>

      {pendingRows.map((row) => (
        <div key={row.account.id} className="mt-3">
          <Callout
            tone="accent"
            action={
              <Button
                size="sm"
                variant="secondary"
                aria-label={contextLabel(row, t('sessions.saveProfile'))}
                loading={busyKey === `save:${row.account.id}`}
                disabled={Boolean(busyKey) && busyKey !== `save:${row.account.id}`}
                onClick={() => void save(row)}
                icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {t('sessions.saveProfile')}
              </Button>
            }
          >
            {t('sessions.pendingBanner', { name: row.detail.website.name })}
          </Callout>
        </div>
      ))}

      <div className="mt-5">
        {app.websitesLoading && rows.length === 0 ? (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label={t('common.loading')}>
            {[0, 1].map((index) => (
              <div key={index} className="h-36 animate-pulse rounded-2xl border border-line bg-surface" />
            ))}
          </div>
        ) : app.websitesError && rows.length === 0 ? (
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
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-14 text-center">
            <h2 className="text-lg font-semibold text-ink">{t('sessions.emptyTitle')}</h2>
            <p className="mt-1.5 max-w-[46ch] text-sm text-muted">{t('sessions.emptyBody')}</p>
            <Button
              variant="primary"
              className="mt-5"
              onClick={() => onNavigate({ name: 'add' })}
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              {t('sessions.emptyAction')}
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-3" aria-label={t('sessions.title')}>
            {rows.map((row) => {
              const { detail, account, session } = row;
              const availability: SessionAvailability = session?.availability ?? 'unknown';
              const isBrowser = account.authenticationType === 'browser_session';
              const isCredential = account.authenticationType === 'credential_manager';
              const launchKey = `launch:${account.id}`;
              const reauthKey = `reauth:${account.id}`;
              const saveKey = `save:${account.id}`;
              const unavailableKey = `unavailable:${account.id}`;
              const pending = isBrowser && availability === 'pending';
              const canCopyCredential =
                isCredential && account.credentialStored && !detail.settings.disableAutofill;
              return (
                <li
                  key={account.id}
                  className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <AccountAvatar
                        color={account.color}
                        icon={account.icon}
                        initial={account.displayName}
                        size="lg"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold leading-snug text-ink">
                          {account.displayName}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {account.usernameLabel} · {detail.website.name}{' '}
                          <span className="font-mono text-[11.5px]">({detail.website.domain})</span>
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <Badge tone={AVAILABILITY_TONE[availability]}>
                            {t(`sessions.availability.${availability}`)}
                          </Badge>
                          <span className="text-[11.5px] text-muted">
                            {t(`sessions.availabilityDesc.${availability}`)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        aria-label={contextLabel(row, t('sessions.launch'))}
                        loading={busyKey === launchKey}
                        disabled={Boolean(busyKey) && busyKey !== launchKey}
                        onClick={() => void launch(row)}
                        icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        {t('sessions.launch')}
                      </Button>
                      {isBrowser ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={contextLabel(row, t('sessions.reauth'))}
                          loading={busyKey === reauthKey}
                          disabled={Boolean(busyKey) && busyKey !== reauthKey}
                          onClick={() => void reauth(row)}
                        >
                          {t('sessions.reauth')}
                        </Button>
                      ) : null}
                      {pending && detail.settings.sessionPersistence ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={contextLabel(row, t('sessions.saveProfile'))}
                          loading={busyKey === saveKey}
                          disabled={Boolean(busyKey) && busyKey !== saveKey}
                          onClick={() => void save(row)}
                        >
                          {t('sessions.saveProfile')}
                        </Button>
                      ) : null}
                      {canCopyCredential ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={contextLabel(row, t('sessions.copyPassword'))}
                          onClick={() => openCopyDialog(row)}
                          icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          {t('sessions.copyPassword')}
                        </Button>
                      ) : null}
                      {availability === 'available' && account.hasSavedProfile ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={contextLabel(row, t('sessions.markUnavailable'))}
                          loading={busyKey === unavailableKey}
                          disabled={Boolean(busyKey) && busyKey !== unavailableKey}
                          onClick={() => void markUnavailable(row)}
                          icon={<UserX className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          {t('sessions.markUnavailable')}
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <dl className="mt-4 grid gap-x-6 gap-y-3 border-t border-line pt-3.5 text-xs sm:grid-cols-3">
                    <div>
                      <dt className="text-faint">{t('sessions.colLastAuth')}</dt>
                      <dd className="mt-0.5 text-ink">
                        {session?.lastAuthenticatedAt
                          ? formatDateTime(session.lastAuthenticatedAt, lang)
                          : t('common.never')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-faint">{t('sessions.colLastChecked')}</dt>
                      <dd className="mt-0.5 text-ink">
                        {session?.lastCheckedAt
                          ? formatDateTime(session.lastCheckedAt, lang)
                          : t('common.notAvailable')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-faint">{t('sessions.colProfile')}</dt>
                      <dd className="mt-0.5 font-mono text-[11.5px] text-ink">
                        {session?.profileId
                          ? t('sessions.profileValue', { id: shortId(session.profileId) })
                          : t('sessions.profileNone')}
                      </dd>
                      <dd className="mt-0.5 text-[11px] text-faint">{t('sessions.providerUnknown')}</dd>
                    </div>
                  </dl>

                  {pending ? (
                    <p className="mt-3 text-xs leading-relaxed text-muted">{t('sessions.saveHint')}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal
        open={copyTarget !== null}
        onClose={closeCopyDialog}
        title={t('sessions.copyTitle')}
        description={
          copyTarget
            ? t('sessions.copyBody', {
                account: copyTarget.account.displayName,
                origin: copyTarget.detail.website.normalizedOrigin,
              })
            : undefined
        }
      >
        <form onSubmit={submitCopy} className="flex flex-col gap-4" noValidate>
          {copyError ? <Callout tone="danger">{errorText(t, copyError)}</Callout> : null}
          <Field id="copy-master-password" label={t('vault.passwordLabel')}>
            {({ describedBy, invalid }) => (
              <TextInput
                id="copy-master-password"
                type="password"
                data-autofocus
                autoComplete="current-password"
                value={copyPassword}
                onChange={(event) => setCopyPassword(event.target.value)}
                disabled={copyBusy}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={closeCopyDialog} disabled={copyBusy}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={copyBusy}
              icon={<Copy className="h-4 w-4" aria-hidden="true" />}
            >
              {t('sessions.copySubmit')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
