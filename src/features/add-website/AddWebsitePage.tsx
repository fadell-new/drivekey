import { useCallback, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  LockKeyhole,
  Plus,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { api, normalizeAppError } from '../../lib/api';
import { errorText, extractIssues } from '../../lib/errors';
import { collapseWhitespace } from '../../lib/validation';
import {
  normalizeAllowlistEntry,
  parseWebsiteUrl,
  replaceUrlHost,
  validateAddWebsiteLocal,
  validateAllowlistEntry,
  validateDescriptionCode,
  validateHostnameCode,
  validateIconUrlCode,
  validateNameCode,
  validateAccountNameCode,
  validateUsernameCode,
  validateAccountDescriptionCode,
} from '../../lib/validation';
import type { AppError, CreateWebsiteInput, WebsiteDetail, WebsiteDraft } from '../../lib/types';
import type { Route } from '../../lib/routes';
import { useApp } from '../../state/AppContext';
import {
  AccountAvatar,
  Badge,
  Button,
  Callout,
} from '../../components/ui';
import { AUTH_OPTIONS, FIELD_IDS, buildSettingsInput, defaultFormState, formStateFromDetail, mapBackendField, type AddWebsiteFormState, type FieldError, type FieldErrors } from './types';
import { AccountSection, SecuritySection, SessionSection, WebsiteInfoSection } from './sections';
import { WebsitePreview } from './WebsitePreview';

interface AddWebsitePageProps {
  editDetail?: WebsiteDetail | null;
  onNavigate: (route: Route) => void;
}

const FOCUS_ORDER = [
  'url',
  'domain',
  'name',
  'category',
  'iconUrl',
  'description',
  'account.displayName',
  'account.usernameLabel',
  'account.description',
  'credential.password',
  'domainAllowlist',
];

function focusFirstError(errors: FieldErrors) {
  const first = FOCUS_ORDER.find((key) => errors[key]);
  if (!first) return;
  const id = first === 'domainAllowlist' ? 'allowlist-input' : FIELD_IDS[first];
  if (!id) return;
  window.setTimeout(() => {
    const element = document.getElementById(id);
    if (element instanceof HTMLElement) {
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, 0);
}

function prepareAllowlist(state: AddWebsiteFormState): { list: string[]; error?: FieldError } {
  const list = [...state.allowlist];
  const pending = state.allowlistInput.trim();
  if (!pending) return { list };
  const code = validateAllowlistEntry(pending);
  if (code) return { list, error: { code } };
  const normalized = normalizeAllowlistEntry(pending);
  if (list.includes(normalized)) return { list };
  if (list.length >= 50) return { list, error: { code: 'allowlist_too_long' } };
  list.push(normalized);
  return { list };
}

export function AddWebsitePage({ editDetail, onNavigate }: AddWebsitePageProps) {
  const { t } = useI18n();
  const app = useApp();
  const editMode = Boolean(editDetail);
  const credentialStored = Boolean(editDetail?.accounts[0]?.credentialStored);
  const vault = app.status?.vault ?? null;
  const usbConnected = app.status?.usb.connected ?? true;

  const [state, setState] = useState<AddWebsiteFormState>(() =>
    editDetail ? formStateFromDetail(editDetail) : defaultFormState(),
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  const [saveError, setSaveError] = useState<AppError | null>(null);
  const [saved, setSaved] = useState<WebsiteDetail | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [successError, setSuccessError] = useState<AppError | null>(null);

  const inspectSeq = useRef(0);
  const inflightRef = useRef<{ url: string; allowHttp: boolean } | null>(null);

  const set = useCallback((patch: Partial<AddWebsiteFormState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  // -------------------------------------------------------------------------
  // URL inspection
  // -------------------------------------------------------------------------

  const runInspection = useCallback(async (rawUrl: string, allowHttp: boolean) => {
    const url = rawUrl.trim();
    if (!url) {
      inspectSeq.current += 1;
      inflightRef.current = null;
      setState((prev) => ({
        ...prev,
        inspectStatus: 'idle',
        inspection: null,
        inspectErrorCode: null,
        errors: { ...prev.errors, url: undefined },
      }));
      return;
    }
    if (inflightRef.current && inflightRef.current.url === url && inflightRef.current.allowHttp === allowHttp) {
      return;
    }
    const seq = ++inspectSeq.current;
    inflightRef.current = { url, allowHttp };
    setState((prev) => ({ ...prev, inspectStatus: 'loading', inspectErrorCode: null }));
    try {
      const info = await api.inspectWebsiteUrl(url, allowHttp);
      if (seq !== inspectSeq.current) return;
      inflightRef.current = null;
      setState((prev) => ({
        ...prev,
        inspectStatus: 'done',
        inspection: info,
        inspectErrorCode: null,
        domain: info.domain,
        name: prev.nameEdited ? prev.name : info.suggestedName,
        category: prev.categoryEdited ? prev.category : info.suggestedCategory,
        errors: { ...prev.errors, url: undefined, domain: undefined },
      }));
    } catch (error) {
      if (seq !== inspectSeq.current) return;
      inflightRef.current = null;
      const err = normalizeAppError(error);
      setState((prev) => ({
        ...prev,
        inspectStatus: 'error',
        inspection: null,
        inspectErrorCode: err.code,
        errors: { ...prev.errors, url: { code: err.code, message: err.message } },
      }));
    }
  }, []);

  const handleInspect = useCallback(() => {
    const current = stateRef.current;
    void runInspection(current.url, !current.enforceHttps);
  }, [runInspection]);

  const handleUrlChange = useCallback((value: string) => {
    inspectSeq.current += 1;
    inflightRef.current = null;
    setState((prev) => ({
      ...prev,
      url: value,
      domain: '',
      inspectStatus: 'idle',
      inspection: null,
      inspectErrorCode: null,
      errors: { ...prev.errors, url: undefined, domain: undefined },
    }));
  }, []);

  const handleUrlBlur = useCallback(() => {
    const current = stateRef.current;
    const trimmed = current.url.trim();
    setState((prev) => ({ ...prev, touched: { ...prev.touched, url: true } }));
    if (!trimmed) return;
    if (
      current.inspectStatus === 'done' &&
      current.inspection &&
      current.inspection.input.trim() === trimmed
    ) {
      return;
    }
    if (current.inspectStatus === 'error' && current.inspectErrorCode) {
      // Avoid hammering the same failing input; explicit Inspect or a change retries.
      if (current.inspection === null && current.touched.url) {
        return;
      }
    }
    void runInspection(trimmed, !current.enforceHttps);
  }, [runInspection]);

  const handleDomainBlur = useCallback(() => {
    const current = stateRef.current;
    if (current.domainLocked) return;
    const raw = current.domain.trim();
    if (!raw) {
      setState((prev) => ({ ...prev, domain: '', errors: { ...prev.errors, domain: undefined } }));
      return;
    }
    const code = validateHostnameCode(raw);
    if (code) {
      setState((prev) => ({
        ...prev,
        touched: { ...prev.touched, domain: true },
        errors: { ...prev.errors, domain: { code } },
      }));
      return;
    }
    const host = new URL(`https://${raw}`).hostname.toLowerCase();
    const parsed = parseWebsiteUrl(current.url, true);
    if (parsed.ok && parsed.parsed && parsed.parsed.domain === host) {
      setState((prev) => ({
        ...prev,
        domain: host,
        errors: { ...prev.errors, domain: undefined },
      }));
      return;
    }
    const rewritten = replaceUrlHost(current.url, host);
    if (!rewritten) {
      setState((prev) => ({
        ...prev,
        errors: { ...prev.errors, domain: { code: 'invalid_url' } },
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      domain: host,
      url: rewritten,
      errors: { ...prev.errors, domain: undefined, url: undefined },
    }));
    void runInspection(rewritten, !current.enforceHttps);
  }, [runInspection]);

  const handleAuthTypeChange = useCallback((authType: AddWebsiteFormState['authType']) => {
    setState((prev) => ({
      ...prev,
      authType,
      errors: { ...prev.errors, 'credential.password': undefined },
    }));
  }, []);

  const handlePasswordChange = useCallback((password: string) => {
    setState((prev) => ({
      ...prev,
      password,
      errors: { ...prev.errors, 'credential.password': undefined },
    }));
  }, []);

  const handleUseSuggestedIcon = useCallback(() => {
    const suggested = stateRef.current.inspection?.suggestedIconUrl;
    if (!suggested) return;
    setState((prev) => ({
      ...prev,
      iconUrl: suggested,
      iconEdited: true,
      errors: { ...prev.errors, iconUrl: undefined },
    }));
  }, []);

  const handleToggleEnforceHttps = useCallback(
    (next: boolean) => {
      setState((prev) => ({
        ...prev,
        enforceHttps: next,
        errors: { ...prev.errors, url: undefined },
      }));
      const current = stateRef.current;
      inflightRef.current = null;
      if (current.url.trim()) {
        void runInspection(current.url, !next);
      }
    },
    [runInspection],
  );

  // -------------------------------------------------------------------------
  // Allowlist editor
  // -------------------------------------------------------------------------

  const commitAllowlist = useCallback((entryRaw: string) => {
    const current = stateRef.current;
    const entry = entryRaw.trim().replace(/,+$/, '');
    if (!entry) return;
    const code = validateAllowlistEntry(entry);
    if (code) {
      setState((prev) => ({
        ...prev,
        allowlistError: { code },
        errors: { ...prev.errors, domainAllowlist: undefined },
      }));
      return;
    }
    const normalized = normalizeAllowlistEntry(entry);
    if (current.allowlist.includes(normalized)) {
      setState((prev) => ({ ...prev, allowlistInput: '', allowlistError: null }));
      return;
    }
    if (current.allowlist.length >= 50) {
      setState((prev) => ({ ...prev, allowlistError: { code: 'allowlist_too_long' } }));
      return;
    }
    setState((prev) => ({
      ...prev,
      allowlist: [...prev.allowlist, normalized],
      allowlistInput: '',
      allowlistError: null,
      errors: { ...prev.errors, domainAllowlist: undefined },
    }));
  }, []);

  const handleAllowlistInputChange = useCallback((value: string) => {
    if (value.includes(',')) {
      const parts = value.split(',');
      const last = parts.pop() ?? '';
      setState((prev) => ({ ...prev, allowlistInput: last, allowlistError: null }));
      // Commit each completed segment against the latest queued entries sequentially.
      parts.forEach((part) => {
        if (part.trim()) commitAllowlist(part);
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      allowlistInput: value,
      allowlistError: null,
      errors: { ...prev.errors, domainAllowlist: undefined },
    }));
  }, [commitAllowlist]);

  const handleAllowlistKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter' || event.key === ',') {
        event.preventDefault();
        commitAllowlist(stateRef.current.allowlistInput);
      } else if (event.key === 'Backspace' && stateRef.current.allowlistInput === '') {
        const list = stateRef.current.allowlist;
        if (list.length > 0) {
          setState((prev) => ({ ...prev, allowlist: prev.allowlist.slice(0, -1) }));
        }
      }
    },
    [commitAllowlist],
  );

  const handleAddAllowlist = useCallback(() => {
    commitAllowlist(stateRef.current.allowlistInput);
  }, [commitAllowlist]);

  const handleRemoveAllowlist = useCallback((entry: string) => {
    setState((prev) => ({
      ...prev,
      allowlist: prev.allowlist.filter((item) => item !== entry),
      allowlistError: null,
      errors: { ...prev.errors, domainAllowlist: undefined },
    }));
  }, []);

  // -------------------------------------------------------------------------
  // Field blur validation
  // -------------------------------------------------------------------------

  const handleBlur = useCallback(
    (field: string) => {
      const current = stateRef.current;
      if (field === 'url') {
        handleUrlBlur();
        return;
      }
      let code: string | null = null;
      switch (field) {
        case 'name':
          code = validateNameCode(current.name);
          break;
        case 'domain':
          handleDomainBlur();
          return;
        case 'description':
          code = validateDescriptionCode(current.description);
          break;
        case 'iconUrl':
          code = validateIconUrlCode(current.iconUrl);
          break;
        case 'account.displayName':
          code = validateAccountNameCode(current.accountDisplayName);
          break;
        case 'account.usernameLabel':
          code = validateUsernameCode(current.usernameLabel);
          break;
        case 'account.description':
          code = validateAccountDescriptionCode(current.accountDescription);
          break;
        case 'credential.password':
          if (current.authType === 'credential_manager') {
            const mustHave = !editMode || !credentialStored || current.password.length > 0;
            if (mustHave && !current.password) code = 'credential_required';
            else if ([...current.password].length > 512) code = 'credential_too_long';
          }
          break;
        default:
          break;
      }
      setState((prev) => ({
        ...prev,
        touched: { ...prev.touched, [field]: true },
        errors: { ...prev.errors, [field]: code ? { code } : undefined },
      }));
    },
    [editMode, credentialStored, handleUrlBlur, handleDomainBlur],
  );

  // -------------------------------------------------------------------------
  // Submit
  // -------------------------------------------------------------------------

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || saved) return;
    if (!usbConnected) return;
    setSaveError(null);

    const current = stateRef.current;
    const allowPrep = prepareAllowlist(current);
    if (allowPrep.error) {
      setState((prev) => ({
        ...prev,
        allowlistError: allowPrep.error ?? null,
        errors: { ...prev.errors, domainAllowlist: allowPrep.error },
      }));
      return;
    }

    let working: AddWebsiteFormState = { ...current, allowlist: allowPrep.list, allowlistInput: '' };
    let domainError: FieldError | undefined;

    if (!working.domainLocked) {
      if (working.domain.trim()) {
        const code = validateHostnameCode(working.domain);
        if (code) {
          domainError = { code };
        } else {
          const host = new URL(`https://${working.domain.trim()}`).hostname.toLowerCase();
          const parsed = parseWebsiteUrl(working.url, true);
          if (parsed.ok && parsed.parsed && parsed.parsed.domain === host) {
            working = { ...working, domain: host };
          } else {
            const rewritten = replaceUrlHost(working.url, host);
            if (rewritten) working = { ...working, domain: host, url: rewritten };
            else domainError = { code: 'invalid_domain' };
          }
        }
      } else {
        const parsed = parseWebsiteUrl(working.url, !working.enforceHttps);
        if (parsed.ok && parsed.parsed) working = { ...working, domain: parsed.parsed.domain };
      }
    }

    const draft: WebsiteDraft = {
      name: working.name,
      url: working.url,
      category: working.category,
      description: working.description,
      iconUrl: working.iconUrl,
      enforceHttps: working.enforceHttps,
      domainAllowlist: allowPrep.list,
    };
    const local = validateAddWebsiteLocal(draft, {
      mode: editMode ? 'edit' : 'create',
      authenticationType: working.authType,
      password: working.password,
      credentialStored,
      accountName: working.accountDisplayName,
      username: working.usernameLabel,
      accountDescription: working.accountDescription,
    });
    const localErrors: FieldErrors = {};
    const localKeyMap: Record<string, string> = {
      name: 'name',
      url: 'url',
      description: 'description',
      iconUrl: 'iconUrl',
      domainAllowlist: 'domainAllowlist',
      accountName: 'account.displayName',
      username: 'account.usernameLabel',
      accountDescription: 'account.description',
      password: 'credential.password',
    };
    for (const [key, code] of Object.entries(local)) {
      if (code) localErrors[localKeyMap[key] ?? key] = { code };
    }
    if (domainError) localErrors.domain = domainError;

    if (Object.keys(localErrors).length > 0) {
      const touched = { ...working.touched };
      Object.keys(localErrors).forEach((key) => {
        touched[key] = true;
      });
      setState((prev) => ({
        ...prev,
        ...working,
        touched,
        errors: localErrors,
        allowlistInput: '',
      }));
      focusFirstError(localErrors);
      return;
    }

    const websiteFields = {
      name: collapseWhitespace(working.name),
      url: working.url,
      category: working.category,
      description: working.description.trim() || null,
      iconUrl: working.iconUrl.trim() || null,
    };
    const accountFields = {
      displayName: collapseWhitespace(working.accountDisplayName),
      usernameLabel: working.usernameLabel.trim(),
      description: working.accountDescription.trim() || null,
      color: working.color,
      icon: working.icon,
    };
    const settings = buildSettingsInput(working);
    const newPassword = working.authType === 'credential_manager' && working.password.length > 0 ? working.password : null;

    setSubmitting(true);
    try {
      let detail: WebsiteDetail;
      if (editMode && editDetail) {
        // One transactional command: website metadata + settings + account (+ replacement
        // credential) either all commit or all roll back.
        const existingAccount = editDetail.accounts[0];
        detail = await api.updateWebsite({
          websiteId: editDetail.website.id,
          website: websiteFields,
          settings,
          account: existingAccount
            ? {
                accountId: existingAccount.id,
                account: accountFields,
                credential: newPassword ? { password: newPassword } : null,
              }
            : null,
        });
      } else {
        const payload: CreateWebsiteInput = {
          website: websiteFields,
          account: { ...accountFields, authenticationType: working.authType },
          credential: newPassword ? { password: newPassword } : null,
          settings,
        };
        detail = await api.createWebsite(payload);
      }
      setState((prev) => ({
        ...prev,
        ...working,
        password: '',
        errors: {},
        allowlistError: null,
        allowlistInput: '',
        touched: {},
      }));
      setSaved(detail);
      await app.refreshAll();
    } catch (error) {
      const err = normalizeAppError(error);
      const issues = extractIssues(err);
      const mapped: FieldErrors = {};
      for (const issue of issues) {
        const key = mapBackendField(issue.field);
        mapped[key] = { code: issue.code, message: issue.message };
      }
      if (err.code === 'duplicate_website') {
        mapped.url = { code: 'duplicate_website' };
      }
      if (err.code === 'duplicate_account') {
        mapped['account.usernameLabel'] = { code: 'duplicate_account' };
      }
      if (Object.keys(mapped).length > 0) {
        setState((prev) => ({
          ...prev,
          errors: { ...prev.errors, ...mapped },
          touched: {
            ...prev.touched,
            ...Object.fromEntries(Object.keys(mapped).map((key) => [key, true])),
          },
        }));
        focusFirstError(mapped);
      }
      setSaveError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLaunchSaved() {
    const account = saved?.accounts[0];
    if (!account) return;
    setLaunching(true);
    setSuccessError(null);
    try {
      const result = await api.launchWebsite(account.id);
      app.notify(
        'ok',
        t(result.mode === 'savedProfile' ? 'registry.launchedToast' : 'sessions.launchedToast', {
          name: saved?.website.name ?? '',
        }),
      );
    } catch (error) {
      setSuccessError(normalizeAppError(error));
    } finally {
      setLaunching(false);
    }
  }

  function handleReset() {
    inspectSeq.current += 1;
    inflightRef.current = null;
    setState(defaultFormState());
    setSaveError(null);
    setSaved(null);
    setSuccessError(null);
    document.getElementById('main-scroll')?.scrollTo({ top: 0 });
  }

  const errorCount = useMemo(
    () => Object.values(state.errors).filter(Boolean).length + (state.allowlistError ? 1 : 0),
    [state.errors, state.allowlistError],
  );

  // -------------------------------------------------------------------------
  // Success state
  // -------------------------------------------------------------------------

  if (saved) {
    const account = saved.accounts[0];
    const auth = AUTH_OPTIONS.find((option) => option.value === (account?.authenticationType ?? 'manual'));
    return (
      <div className="enter mx-auto w-full max-w-[1440px] px-6 py-6 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-[760px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="px-7 pb-7 pt-8">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-ok/25 bg-ok-soft text-ok"
              aria-hidden="true"
            >
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="mt-5 text-[24px] font-semibold tracking-[-0.02em] text-ink">
              {t('add.success.title')}
            </h1>
            <p className="mt-2 max-w-[58ch] text-sm leading-relaxed text-muted">
              {t(editMode ? 'add.success.editBody' : 'add.success.body', { name: saved.website.name })}
            </p>

            <div className="mt-5 flex items-center gap-4 rounded-xl border border-line bg-bg/50 p-4">
              <AccountAvatar
                color={account?.color ?? 'blue'}
                icon={account?.icon ?? 'letter'}
                initial={account?.displayName || saved.website.name}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-ink">{saved.website.name}</p>
                <p className="mt-0.5 break-all font-mono text-[12px] text-muted">
                  {saved.website.normalizedOrigin}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {auth ? <Badge tone="accent">{t(auth.labelKey)}</Badge> : null}
                  {account ? <Badge tone="neutral">{account.displayName}</Badge> : null}
                  {saved.settings.enforceHttps ? <Badge tone="ok">HTTPS</Badge> : null}
                  {account?.credentialStored ? (
                    <Badge tone="ok">{t('add.editPasswordStored')}</Badge>
                  ) : null}
                </div>
              </div>
            </div>

            <p className="mt-4 max-w-[64ch] text-[13px] leading-relaxed text-muted">
              {t(
                account?.authenticationType === 'browser_session'
                  ? 'add.success.nextBrowser'
                  : 'add.success.nextOther',
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-line bg-raised/40 px-7 py-4">
            <Button variant="primary" onClick={() => onNavigate({ name: 'registry' })}>
              {t('add.success.viewRegistry')}
            </Button>
            {account ? (
              <Button
                variant="secondary"
                onClick={() => void handleLaunchSaved()}
                loading={launching}
                icon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
              >
                {t('add.success.launchNow')}
              </Button>
            ) : null}
            {!editMode ? (
              <Button
                variant="ghost"
                onClick={handleReset}
                icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                {t('add.success.addAnother')}
              </Button>
            ) : null}
          </div>

          {successError ? (
            <div className="px-7 pb-5">
              <Callout
                tone="danger"
                action={
                  successError.code === 'vault_locked' ? (
                    <Button size="sm" variant="secondary" onClick={() => app.openUnlock(t('vault.unlockReason'))}>
                      {t('status.unlockCta')}
                    </Button>
                  ) : undefined
                }
              >
                {errorText(t, successError)}
              </Callout>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Form state
  // -------------------------------------------------------------------------

  const saveErrorText = saveError
    ? saveError.code === 'validation_failed' && extractIssues(saveError).length > 0
      ? t('add.validationSummary')
      : errorText(t, saveError)
    : null;

  return (
    <div className="enter mx-auto w-full max-w-[1440px] px-6 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
            {editMode ? t('add.editTitle') : t('add.title')}
          </h1>
          <p className="mt-1.5 max-w-[64ch] text-sm leading-relaxed text-muted">
            {editMode ? t('add.editSubtitle') : t('add.subtitle')}
          </p>
        </div>
        {editMode ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onNavigate({ name: 'registry' })}
            icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
          >
            {t('common.back')}
          </Button>
        ) : null}
      </div>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_384px]">
        <form noValidate onSubmit={handleSubmit} className="min-w-0" aria-label={editMode ? t('add.editTitle') : t('add.title')}>
          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <WebsiteInfoSection
              state={state}
              set={set}
              onBlur={handleBlur}
              onUrlChange={handleUrlChange}
              onInspect={handleInspect}
              onDomainChange={(value) =>
                setState((prev) => ({
                  ...prev,
                  domain: value,
                  errors: { ...prev.errors, domain: undefined },
                }))
              }
              onDomainBlur={handleDomainBlur}
              onUseSuggestedIcon={handleUseSuggestedIcon}
            />
            <AccountSection
              state={state}
              set={set}
              onBlur={handleBlur}
              onAuthTypeChange={handleAuthTypeChange}
              onPasswordChange={handlePasswordChange}
              vault={vault}
              vaultLoading={app.statusLoading}
              editMode={editMode}
              credentialStored={credentialStored}
              onUnlock={() => app.openUnlock(t('vault.unlockReason'))}
              onOpenVault={() => onNavigate({ name: 'vault' })}
            />
            <SessionSection state={state} set={set} detail={editDetail ?? null} editMode={editMode} />
            <SecuritySection
              state={state}
              set={set}
              onToggleEnforceHttps={handleToggleEnforceHttps}
              onAllowlistInputChange={handleAllowlistInputChange}
              onAllowlistKeyDown={handleAllowlistKeyDown}
              onAddAllowlist={handleAddAllowlist}
              onRemoveAllowlist={handleRemoveAllowlist}
            />
          </div>

          {saveError ? (
            <div className="mt-4">
              <Callout
                tone="danger"
                title={t('add.error.title')}
                action={
                  saveError.code === 'vault_locked' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => app.openUnlock(t('vault.unlockReason'))}
                    >
                      {t('add.credential.unlockNow')}
                    </Button>
                  ) : undefined
                }
              >
                <p>{saveErrorText}</p>
                {errorCount > 0 ? (
                  <p className="mt-1 text-xs text-muted">{t('add.status.issues', { count: errorCount })}</p>
                ) : null}
              </Callout>
            </div>
          ) : errorCount > 0 ? (
            <p className="mt-4 flex items-center gap-2 text-xs text-danger" role="status">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              {t('add.status.issues', { count: errorCount })}
            </p>
          ) : null}

          {!usbConnected ? (
            <div className="mt-4">
              <Callout tone="danger">{t('add.usbBanner')}</Callout>
            </div>
          ) : null}

          <div className="mt-5 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex max-w-[56ch] items-start gap-2 text-xs leading-relaxed text-muted">
              <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>{t('add.actionsNote')}</span>
            </p>
            <div className="flex shrink-0 items-center justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => onNavigate({ name: editMode ? 'registry' : 'dashboard' })}
                disabled={submitting}
              >
                {t('add.cancel')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={!usbConnected}
                icon={<Save className="h-4 w-4" aria-hidden="true" />}
              >
                {submitting ? t('add.saving') : editMode ? t('add.saveEdit') : t('add.save')}
              </Button>
            </div>
          </div>
        </form>

        <div className="xl:sticky xl:top-3 xl:self-start">
          <WebsitePreview
            state={state}
            vault={vault}
            statusLoading={app.statusLoading}
            onOpenVault={() => onNavigate({ name: 'vault' })}
            onUnlock={() => app.openUnlock(t('vault.unlockReason'))}
          />
        </div>
      </div>
    </div>
  );
}
