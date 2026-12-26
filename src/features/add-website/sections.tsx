import { useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  AppWindow,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  Fingerprint,
  Globe2,
  KeyRound,
  Link2,
  LockKeyhole,
  PencilLine,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useI18n, type I18nKey } from '../../i18n';
import { codeText } from '../../lib/errors';
import { passwordStrength, shortId } from '../../lib/format';
import {
  ACCOUNT_COLORS,
  ACCOUNT_ICONS,
  WEBSITE_CATEGORIES,
  type AuthenticationType,
  type VaultStatus,
  type WebsiteDetail,
} from '../../lib/types';
import {
  AccountAvatar,
  ACCOUNT_COLOR_DOT,
  Badge,
  Button,
  Callout,
  Field,
  Select,
  Spinner,
  Switch,
  TextInput,
  Textarea,
  cn,
} from '../../components/ui';
import { AUTH_OPTIONS, type AddWebsiteFormState, type FieldError } from './types';

function SectionHeader({
  id,
  icon,
  title,
  description,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <header className="flex items-start gap-3">
      <span
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-raised text-accent"
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          {title}
        </h2>
        <p className="mt-0.5 max-w-[62ch] text-xs leading-relaxed text-muted">{description}</p>
      </div>
    </header>
  );
}

function errorNode(t: ReturnType<typeof useI18n>['t'], error: FieldError | undefined): string | undefined {
  return error ? codeText(t, error.code, error.message) : undefined;
}

/** Roving arrow-key navigation for custom `role="radio"` button groups. */
function handleRadioKeyDown(event: KeyboardEvent<HTMLDivElement>) {
  const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const radios = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not([disabled])'),
  );
  if (radios.length === 0) return;
  const current = radios.indexOf(document.activeElement as HTMLButtonElement);
  let next: number;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    next = (current + 1 + radios.length) % radios.length;
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    next = (current - 1 + radios.length) % radios.length;
  } else if (event.key === 'Home') {
    next = 0;
  } else {
    next = radios.length - 1;
  }
  event.preventDefault();
  const target = radios[next];
  target.focus();
  target.click();
}

const PASSWORD_STRENGTH_KEYS = [
  'add.credential.strength.weak',
  'add.credential.strength.weak',
  'add.credential.strength.fair',
  'add.credential.strength.good',
  'add.credential.strength.strong',
] as const;

// ---------------------------------------------------------------------------
// Section A — Website information
// ---------------------------------------------------------------------------

export interface WebsiteSectionProps {
  state: AddWebsiteFormState;
  set: (patch: Partial<AddWebsiteFormState>) => void;
  onBlur: (field: string) => void;
  onUrlChange: (value: string) => void;
  onInspect: () => void;
  onDomainChange: (value: string) => void;
  onDomainBlur: () => void;
  onUseSuggestedIcon: () => void;
}

export function WebsiteInfoSection({
  state,
  set,
  onBlur,
  onUrlChange,
  onInspect,
  onDomainChange,
  onDomainBlur,
  onUseSuggestedIcon,
}: WebsiteSectionProps) {
  const { t } = useI18n();
  const descriptionLen = [...state.description].length;
  const urlError = errorNode(t, state.errors.url);
  const domainError = errorNode(t, state.errors.domain);
  const nameError = errorNode(t, state.errors.name);
  const iconError = errorNode(t, state.errors.iconUrl);
  const descError = errorNode(t, state.errors.description);
  const inspection = state.inspection;
  const hasSuggestedIcon =
    state.inspectStatus === 'done' &&
    !!inspection?.suggestedIconUrl &&
    state.iconUrl.trim() !== inspection.suggestedIconUrl;

  function handleUrlKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      onInspect();
    }
  }

  return (
    <section className="px-6 py-6" aria-labelledby="section-website-title">
      <SectionHeader
        id="section-website-title"
        icon={<Globe2 className="h-4 w-4" />}
        title={t('add.section.website.title')}
        description={t('add.section.website.desc')}
      />
      <div className="mt-5 flex flex-col gap-5">
        <Field id="website-url" label={t('add.field.url')} hint={t('add.field.urlHint')} error={urlError}>
          {({ describedBy, invalid }) => (
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Link2
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint"
                  aria-hidden="true"
                />
                <TextInput
                  id="website-url"
                  inputMode="url"
                  autoComplete="url"
                  spellCheck={false}
                  placeholder={t('add.field.urlPlaceholder')}
                  value={state.url}
                  disabled={state.domainLocked}
                  onChange={(event) => onUrlChange(event.target.value)}
                  onBlur={() => onBlur('url')}
                  onKeyDown={handleUrlKeyDown}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  className="pl-9 font-mono text-[13px]"
                />
              </div>
              <Button
                variant="secondary"
                onClick={onInspect}
                loading={state.inspectStatus === 'loading'}
                disabled={state.domainLocked}
                icon={<Search className="h-4 w-4" aria-hidden="true" />}
                className="shrink-0"
              >
                {state.inspectStatus === 'loading' ? t('add.field.inspecting') : t('add.field.inspect')}
              </Button>
            </div>
          )}
        </Field>

        {state.inspectStatus === 'loading' ? (
          <div className="flex items-center gap-2 text-xs text-muted" role="status">
            <Spinner />
            <span>{t('add.field.inspecting')}</span>
          </div>
        ) : null}

        {state.inspectStatus === 'done' && inspection ? (
          <div className="enter flex flex-col gap-2.5">
            <Callout
              tone={inspection.recognizedBrand ? 'accent' : 'info'}
              icon={inspection.recognizedBrand ? <BadgeCheck className="h-4 w-4" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
            >
              {inspection.recognizedBrand
                ? t('add.inspect.recognized')
                : t('add.inspect.notRecognized')}
            </Callout>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-line bg-bg/50 px-3.5 py-2.5">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
                {t('add.inspect.normalized')}
              </span>
              <span className="break-all font-mono text-[12px] text-ink">{inspection.origin}</span>
              {inspection.isIdn ? (
                <Badge tone="warn">IDN · {inspection.domain}</Badge>
              ) : null}
            </div>
            {state.inspectStatus === 'done' && inspection.isIdn ? (
              <Callout tone="warn">{t('add.inspect.idn', { punycode: inspection.domain })}</Callout>
            ) : null}
            {inspection.scheme === 'http' ? (
              <Callout tone="warn">{t('add.inspect.http')}</Callout>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-5 md:grid-cols-2">
          <Field id="website-name" label={t('add.field.name')} error={nameError}>
            {({ describedBy, invalid }) => (
              <TextInput
                id="website-name"
                autoComplete="off"
                placeholder={t('add.field.namePlaceholder')}
                value={state.name}
                onChange={(event) =>
                  set({
                    name: event.target.value,
                    nameEdited: event.target.value.trim().length > 0,
                    errors: { ...state.errors, name: undefined },
                  })
                }
                onBlur={() => onBlur('name')}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          <Field
            id="website-domain"
            label={t('add.field.domain')}
            hint={state.domainLocked ? t('add.field.domainLocked') : t('add.field.domainHint')}
            error={domainError}
          >
            {({ describedBy, invalid }) => (
              <TextInput
                id="website-domain"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="example.com"
                value={state.domain}
                disabled={state.domainLocked}
                onChange={(event) => onDomainChange(event.target.value)}
                onBlur={onDomainBlur}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                className="font-mono text-[13px]"
              />
            )}
          </Field>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Field id="website-category" label={t('add.field.category')}>
            {({ describedBy }) => (
              <Select
                id="website-category"
                value={state.category}
                aria-describedby={describedBy}
                onChange={(event) =>
                  set({
                    category: event.target.value as AddWebsiteFormState['category'],
                    categoryEdited: true,
                  })
                }
              >
                {WEBSITE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {t(`category.${category}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <Field
            id="website-icon-url"
            label={t('add.field.iconUrl')}
            hint={t('add.field.iconUrlHint')}
            error={iconError}
          >
            {({ describedBy, invalid }) => (
              <div className="flex flex-col gap-2">
                <TextInput
                  id="website-icon-url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('add.field.iconUrlPlaceholder')}
                  value={state.iconUrl}
                  onChange={(event) =>
                    set({
                      iconUrl: event.target.value,
                      iconEdited: true,
                      errors: { ...state.errors, iconUrl: undefined },
                    })
                  }
                  onBlur={() => onBlur('iconUrl')}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  className="font-mono text-[13px]"
                />
                {hasSuggestedIcon ? (
                  <button
                    type="button"
                    onClick={onUseSuggestedIcon}
                    className="inline-flex w-fit items-center gap-1.5 rounded-md text-xs font-medium text-accent transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('add.field.useSuggestedFavicon')}
                  </button>
                ) : null}
              </div>
            )}
          </Field>
        </div>

        <Field
          id="website-description"
          label={t('add.field.description')}
          optional
          optionalLabel={t('common.optional')}
          counter={`${descriptionLen}/280`}
          error={descError}
        >
          {({ describedBy, invalid }) => (
            <Textarea
              id="website-description"
              rows={3}
              placeholder={t('add.field.descriptionPlaceholder')}
              value={state.description}
              onChange={(event) =>
                set({ description: event.target.value, errors: { ...state.errors, description: undefined } })
              }
              onBlur={() => onBlur('description')}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Section B — Account configuration
// ---------------------------------------------------------------------------

const AUTH_ICONS: Record<AuthenticationType, ReactNode> = {
  browser_session: <AppWindow className="h-4 w-4" />,
  credential_manager: <KeyRound className="h-4 w-4" />,
  passkey: <Fingerprint className="h-4 w-4" />,
  manual: <PencilLine className="h-4 w-4" />,
};

const AUTH_PANEL_KEYS: Record<
  AuthenticationType,
  { title: I18nKey; body: I18nKey; points: I18nKey[] }
> = {
  browser_session: {
    title: 'add.auth.browser_session.panelTitle',
    body: 'add.auth.browser_session.panelBody',
    points: [
      'add.auth.browser_session.point1',
      'add.auth.browser_session.point2',
      'add.auth.browser_session.point3',
    ],
  },
  credential_manager: {
    title: 'add.auth.credential_manager.panelTitle',
    body: 'add.auth.credential_manager.panelBody',
    points: [
      'add.auth.credential_manager.point1',
      'add.auth.credential_manager.point2',
      'add.auth.credential_manager.point3',
    ],
  },
  passkey: {
    title: 'add.auth.passkey.panelTitle',
    body: 'add.auth.passkey.panelBody',
    points: ['add.auth.passkey.point1', 'add.auth.passkey.point2', 'add.auth.passkey.point3'],
  },
  manual: {
    title: 'add.auth.manual.panelTitle',
    body: 'add.auth.manual.panelBody',
    points: [],
  },
};

export interface AccountSectionProps {
  state: AddWebsiteFormState;
  set: (patch: Partial<AddWebsiteFormState>) => void;
  onBlur: (field: string) => void;
  onAuthTypeChange: (authType: AuthenticationType) => void;
  onPasswordChange: (value: string) => void;
  vault: VaultStatus | null;
  vaultLoading: boolean;
  editMode: boolean;
  credentialStored: boolean;
  onUnlock: () => void;
  onOpenVault: () => void;
}

export function AccountSection({
  state,
  set,
  onBlur,
  onAuthTypeChange,
  onPasswordChange,
  vault,
  vaultLoading,
  editMode,
  credentialStored,
  onUnlock,
  onOpenVault,
}: AccountSectionProps) {
  const { t } = useI18n();
  const [showPassword, setShowPassword] = usePasswordVisibility();
  const panel = AUTH_PANEL_KEYS[state.authType];
  const passwordError = errorNode(t, state.errors['credential.password']);
  const passwordScore = passwordStrength(state.password);
  const vaultUnlocked = Boolean(vault?.unlocked);
  const vaultLocked = Boolean(vault?.initialized && !vault.unlocked);
  const vaultNotSet = Boolean(vault && !vault.initialized);
  const needsVaultForNewPassword =
    state.authType === 'credential_manager' && (!editMode || !credentialStored || state.password.length > 0);

  return (
    <section className="px-6 py-6" aria-labelledby="section-account-title">
      <SectionHeader
        id="section-account-title"
        icon={<UserRound className="h-4 w-4" />}
        title={t('add.section.account.title')}
        description={t('add.section.account.desc')}
      />
      <div className="mt-5 flex flex-col gap-5">
        <div className="grid gap-5 md:grid-cols-2">
          <Field
            id="account-display-name"
            label={t('add.account.displayName')}
            error={errorNode(t, state.errors['account.displayName'])}
          >
            {({ describedBy, invalid }) => (
              <TextInput
                id="account-display-name"
                autoComplete="off"
                placeholder={t('add.account.displayNamePlaceholder')}
                value={state.accountDisplayName}
                onChange={(event) =>
                  set({
                    accountDisplayName: event.target.value,
                    errors: { ...state.errors, 'account.displayName': undefined },
                  })
                }
                onBlur={() => onBlur('account.displayName')}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>
          <Field
            id="account-username"
            label={t('add.account.username')}
            hint={t('add.account.usernameHint')}
            error={errorNode(t, state.errors['account.usernameLabel'])}
          >
            {({ describedBy, invalid }) => (
              <TextInput
                id="account-username"
                autoComplete="off"
                spellCheck={false}
                placeholder={t('add.account.usernamePlaceholder')}
                value={state.usernameLabel}
                onChange={(event) =>
                  set({
                    usernameLabel: event.target.value,
                    errors: { ...state.errors, 'account.usernameLabel': undefined },
                  })
                }
                onBlur={() => onBlur('account.usernameLabel')}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>
        </div>

        <Field
          id="account-description"
          label={t('add.account.description')}
          optional
          optionalLabel={t('common.optional')}
          error={errorNode(t, state.errors['account.description'])}
        >
          {({ describedBy, invalid }) => (
            <TextInput
              id="account-description"
              autoComplete="off"
              placeholder={t('add.account.descriptionPlaceholder')}
              value={state.accountDescription}
              onChange={(event) =>
                set({
                  accountDescription: event.target.value,
                  errors: { ...state.errors, 'account.description': undefined },
                })
              }
              onBlur={() => onBlur('account.description')}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,244px)_minmax(0,1fr)]">
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium text-ink">{t('add.account.color')}</legend>
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label={t('add.account.color')}
              onKeyDown={handleRadioKeyDown}
            >
              {ACCOUNT_COLORS.map((color, index) => {
                const checked = state.color === color;
                return (
                  <button
                    key={color}
                    id={`account-color-${index}`}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    tabIndex={checked ? 0 : -1}
                    aria-label={t(`add.account.color.${color}`)}
                    title={t(`add.account.color.${color}`)}
                    onClick={() => set({ color, errors: { ...state.errors, 'account.color': undefined } })}
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-full border transition-[border-color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
                      checked
                        ? 'border-accent ring-2 ring-accent/40 ring-offset-2 ring-offset-surface'
                        : 'border-line hover:border-line-strong',
                    )}
                  >
                    <span className={cn('h-4 w-4 rounded-full', ACCOUNT_COLOR_DOT[color])} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="min-w-0">
            <legend className="mb-2 text-[13px] font-medium text-ink">{t('add.account.icon')}</legend>
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label={t('add.account.icon')}
              onKeyDown={handleRadioKeyDown}
            >
              {ACCOUNT_ICONS.map((icon, index) => {
                const checked = state.icon === icon;
                return (
                  <button
                    key={icon}
                    id={`account-icon-${index}`}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    tabIndex={checked ? 0 : -1}
                    aria-label={t(`add.account.icon.${icon}`)}
                    title={t(`add.account.icon.${icon}`)}
                    onClick={() => set({ icon, errors: { ...state.errors, 'account.icon': undefined } })}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
                      checked
                        ? 'border-accent/60 bg-accent-soft text-accent'
                        : 'border-line bg-bg/40 text-muted hover:border-line-strong hover:text-ink',
                    )}
                  >
                    <AccountAvatar
                      color={state.color}
                      icon={icon}
                      initial={state.accountDisplayName || state.name || 'A'}
                      size="sm"
                      className="h-6 w-6 rounded-md text-[11px]"
                    />
                    <span>{t(`add.account.icon.${icon}`)}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>

        <fieldset aria-describedby={state.authTypeLocked ? 'auth-locked-note' : undefined}>
          <legend id="auth-legend" className="mb-2 text-[13px] font-medium text-ink">
            {t('add.auth.legend')}
          </legend>
          {state.authTypeLocked ? (
            <p
              id="auth-locked-note"
              className="mb-3 flex items-start gap-2 rounded-lg border border-line bg-bg/40 px-3 py-2 text-xs leading-relaxed text-muted"
            >
              <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" aria-hidden="true" />
              <span>{t('add.authLockedEdit')}</span>
            </p>
          ) : null}
          <div
            className="grid gap-2.5 sm:grid-cols-2"
            role="radiogroup"
            aria-labelledby="auth-legend"
            onKeyDown={handleRadioKeyDown}
          >
            {AUTH_OPTIONS.map((option) => {
              const checked = state.authType === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={state.authTypeLocked ? -1 : checked ? 0 : -1}
                  disabled={state.authTypeLocked}
                  onClick={() => onAuthTypeChange(option.value)}
                  className={cn(
                    'group flex h-full items-start gap-3 rounded-xl border p-3.5 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-70',
                    checked
                      ? 'border-accent/60 bg-accent-soft shadow-[0_0_0_1px_rgb(var(--c-accent)/0.25)]'
                      : 'border-line bg-bg/40 hover:border-line-strong hover:bg-raised/60',
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                      checked
                        ? 'border-accent/40 bg-surface text-accent'
                        : 'border-line bg-raised text-muted',
                    )}
                    aria-hidden="true"
                  >
                    {AUTH_ICONS[option.value]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn('text-sm font-medium', checked ? 'text-ink' : 'text-ink')}>
                        {t(option.labelKey)}
                      </span>
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors',
                          checked ? 'border-accent bg-accent text-white' : 'border-line-strong bg-transparent text-transparent',
                        )}
                        aria-hidden="true"
                      >
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      </span>
                    </span>
                    <span className="mt-1 block text-xs leading-relaxed text-muted">{t(option.descKey)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="rounded-xl border border-line bg-bg/40 p-4">
          <h3 className="text-sm font-medium text-ink">{t(panel.title)}</h3>
          <p className="mt-1.5 max-w-[68ch] text-[13px] leading-relaxed text-muted">
            {t(panel.body)}
          </p>
          {panel.points.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-2">
              {panel.points.map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-ink">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                  <span>{t(point)}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {state.authType === 'credential_manager' ? (
            <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4">
              {editMode && credentialStored && !state.password ? (
                <p className="flex items-center gap-2 text-xs text-ok">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('add.editPasswordStored')}
                </p>
              ) : null}
              <Field
                id="credential-password"
                label={editMode && credentialStored ? t('add.credential.newPassword') : t('add.credential.password')}
                hint={
                  editMode && credentialStored
                    ? t('add.credential.keepStored')
                    : t('add.credential.hint')
                }
                error={passwordError}
              >
                {({ describedBy, invalid }) => (
                  <div className="relative max-w-md">
                    <TextInput
                      id="credential-password"
                      type={showPassword ? 'text' : 'password'}
                      value={state.password}
                      onChange={(event) => onPasswordChange(event.target.value)}
                      onBlur={() => onBlur('credential.password')}
                      placeholder={
                        editMode && credentialStored
                          ? t('add.credential.replacePlaceholder')
                          : t('add.credential.placeholder')
                      }
                      autoComplete="new-password"
                      spellCheck={false}
                      autoCapitalize="off"
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? t('vault.hide') : t('vault.show')}
                      aria-pressed={showPassword}
                      title={showPassword ? t('vault.hide') : t('vault.show')}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-[10px] text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                )}
              </Field>
              {state.password ? (
                <div className="flex max-w-md items-center gap-3" aria-live="polite">
                  <div className="flex flex-1 gap-1" aria-hidden="true">
                    {[1, 2, 3, 4].map((step) => (
                      <span
                        key={step}
                        className={cn(
                          'h-1 flex-1 rounded-full transition-colors',
                          passwordScore >= step
                            ? passwordScore <= 1
                              ? 'bg-danger'
                              : passwordScore === 2
                                ? 'bg-warn'
                                : 'bg-ok'
                            : 'bg-line',
                        )}
                      />
                    ))}
                  </div>
                  <span className="w-16 text-right text-xs text-muted">
                    {t(PASSWORD_STRENGTH_KEYS[passwordScore])}
                  </span>
                </div>
              ) : null}

              {!vaultLoading && needsVaultForNewPassword ? (
                vaultUnlocked ? (
                  <p className="flex items-center gap-2 text-xs text-ok" role="status">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t('add.credential.ready')}
                  </p>
                ) : vaultNotSet ? (
                  <Callout
                    tone="warn"
                    action={
                      <Button size="sm" variant="secondary" onClick={onOpenVault}>
                        {t('preview.openVault')}
                      </Button>
                    }
                  >
                    {t('preview.vaultNotSet')}
                  </Callout>
                ) : vaultLocked ? (
                  <Callout
                    tone="warn"
                    action={
                      <Button size="sm" variant="secondary" onClick={onUnlock}>
                        {t('add.credential.unlockNow')}
                      </Button>
                    }
                  >
                    {t('add.credential.unlockNeeded')}
                  </Callout>
                ) : null
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function usePasswordVisibility(): [boolean, (next: boolean) => void] {
  const [show, setShow] = useState(false);
  return [show, setShow];
}

// ---------------------------------------------------------------------------
// Section C — Session settings
// ---------------------------------------------------------------------------

export interface SessionSectionProps {
  state: AddWebsiteFormState;
  set: (patch: Partial<AddWebsiteFormState>) => void;
  detail: WebsiteDetail | null;
  editMode: boolean;
}

export function SessionSection({ state, set, detail, editMode }: SessionSectionProps) {
  const { t, lang } = useI18n();
  const account = detail?.accounts[0];
  const session = detail?.sessions.find((item) => item.accountId === account?.id);
  const availability = editMode && session ? session.availability : 'unknown';
  const lastAuth =
    editMode && session?.lastAuthenticatedAt
      ? new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(session.lastAuthenticatedAt))
      : t('add.session.lastAuthNone');
  const profileLabel =
    editMode && session?.profileId
      ? t('add.session.profileExisting', { id: shortId(session.profileId) })
      : t('add.session.profileNone');

  const availabilityTone =
    availability === 'available'
      ? 'ok'
      : availability === 'pending'
        ? 'accent'
        : availability === 'unavailable' || availability === 'expired'
          ? 'warn'
          : 'neutral';

  return (
    <section className="px-6 py-6" aria-labelledby="section-session-title">
      <SectionHeader
        id="section-session-title"
        icon={<Clock3 className="h-4 w-4" />}
        title={t('add.section.session.title')}
        description={t('add.section.session.desc')}
      />
      <div className="mt-5 flex flex-col gap-5">
        <div className="divide-y divide-line rounded-xl border border-line bg-bg/40 px-4">
          <Switch
            checked={state.autoOpen}
            onCheckedChange={(checked) => set({ autoOpen: checked })}
            label={t('add.session.autoOpen')}
            description={t('add.session.autoOpenDesc')}
          />
          <Switch
            checked={state.sessionPersistence}
            onCheckedChange={(checked) => set({ sessionPersistence: checked })}
            label={t('add.session.persistence')}
            description={t('add.session.persistenceDesc')}
          />
          <Switch
            checked={state.reauthNotification}
            onCheckedChange={(checked) => set({ reauthNotification: checked })}
            label={t('add.session.reauth')}
            description={t('add.session.reauthDesc')}
          />
        </div>

        <dl className="grid gap-x-6 gap-y-4 rounded-xl border border-line bg-bg/40 px-4 py-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted">{t('add.session.availability')}</dt>
            <dd className="mt-1.5">
              <Badge tone={availabilityTone}>{t(`sessions.availability.${availability}`)}</Badge>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                {t('add.session.availabilityDesc')}
              </p>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('add.session.lastAuth')}</dt>
            <dd className="mt-1.5 text-[13px] leading-relaxed text-ink">{lastAuth}</dd>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
              {t('add.session.lastAuthDesc')}
            </p>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('add.session.profile')}</dt>
            <dd className="mt-1.5 break-words text-[13px] leading-relaxed text-ink">{profileLabel}</dd>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
              {t('add.session.profileDesc')}
            </p>
          </div>
        </dl>

        <Callout tone="info">{t('add.session.note')}</Callout>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Section D — Security settings
// ---------------------------------------------------------------------------

export interface SecuritySectionProps {
  state: AddWebsiteFormState;
  set: (patch: Partial<AddWebsiteFormState>) => void;
  onToggleEnforceHttps: (next: boolean) => void;
  onAllowlistInputChange: (value: string) => void;
  onAllowlistKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onAddAllowlist: () => void;
  onRemoveAllowlist: (entry: string) => void;
}

export function SecuritySection({
  state,
  set,
  onToggleEnforceHttps,
  onAllowlistInputChange,
  onAllowlistKeyDown,
  onAddAllowlist,
  onRemoveAllowlist,
}: SecuritySectionProps) {
  const { t } = useI18n();
  const allowlistError = state.allowlistError
    ? codeText(t, state.allowlistError.code, state.allowlistError.message)
    : state.errors.domainAllowlist
      ? errorNode(t, state.errors.domainAllowlist)
      : undefined;

  return (
    <section className="px-6 py-6" aria-labelledby="section-security-title">
      <SectionHeader
        id="section-security-title"
        icon={<ShieldCheck className="h-4 w-4" />}
        title={t('add.section.security.title')}
        description={t('add.section.security.desc')}
      />
      <div className="mt-5 flex flex-col gap-5">
        <div className="divide-y divide-line rounded-xl border border-line bg-bg/40 px-4">
          <Switch
            checked={state.enforceHttps}
            onCheckedChange={onToggleEnforceHttps}
            label={t('add.security.https')}
            description={t('add.security.httpsDesc')}
          />
          <Switch
            checked={state.requireUnlock}
            onCheckedChange={(checked) => set({ requireUnlock: checked })}
            label={t('add.security.requireUnlock')}
            description={t('add.security.requireUnlockDesc')}
          />
          <Switch
            checked={state.requireAuthBeforeAutofill}
            onCheckedChange={(checked) => set({ requireAuthBeforeAutofill: checked })}
            label={t('add.security.requireAuth')}
            description={t('add.security.requireAuthDesc')}
          />
          <Switch
            checked={state.disableAutofill}
            onCheckedChange={(checked) => set({ disableAutofill: checked })}
            label={t('add.security.disableAutofill')}
            description={t('add.security.disableAutofillDesc')}
          />
          <Switch
            checked={state.clearWorkspaceOnExit}
            onCheckedChange={(checked) => set({ clearWorkspaceOnExit: checked })}
            label={t('add.security.clearWorkspace')}
            description={t('add.security.clearWorkspaceDesc')}
          />
        </div>

        {!state.enforceHttps ? (
          <Callout tone="warn" icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}>
            {t('add.security.httpsWarning')}
          </Callout>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="allowlist-input" className="text-[13px] font-medium text-ink">
              {t('add.security.allowlist')}
            </label>
            <span className="tabular text-[11px] text-faint">
              {t('add.security.allowlistLimit', { count: state.allowlist.length, max: 50 })}
            </span>
          </div>
          <p id="allowlist-hint" className="text-xs leading-relaxed text-muted">
            {t('add.security.allowlistDesc')}
          </p>

          {state.allowlist.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-2" aria-label={t('add.security.allowlist')}>
              {state.allowlist.map((entry) => (
                <li
                  key={entry}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-raised py-0.5 pl-3 pr-1 font-mono text-[12px] text-ink"
                >
                  <span>{entry}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveAllowlist(entry)}
                    aria-label={t('add.security.allowlistRemove', { domain: entry })}
                    title={t('add.security.allowlistRemove', { domain: entry })}
                    className="flex h-5 w-5 items-center justify-center rounded-full text-muted transition-colors hover:bg-line hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs italic text-faint">{t('add.security.allowlistEmpty')}</p>
          )}

          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <TextInput
              id="allowlist-input"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('add.security.allowlistPlaceholder')}
              value={state.allowlistInput}
              onChange={(event) => onAllowlistInputChange(event.target.value)}
              onKeyDown={onAllowlistKeyDown}
              aria-invalid={Boolean(allowlistError)}
              aria-describedby={allowlistError ? 'allowlist-hint allowlist-error' : 'allowlist-hint'}
              className="font-mono text-[13px] sm:max-w-sm"
            />
            <Button
              variant="secondary"
              onClick={onAddAllowlist}
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              className="shrink-0"
            >
              {t('add.security.allowlistAdd')}
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted">{t('add.security.allowlistHint')}</p>
          {allowlistError ? (
            <p id="allowlist-error" role="alert" className="flex items-start gap-1.5 text-xs leading-relaxed text-danger">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{allowlistError}</span>
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
