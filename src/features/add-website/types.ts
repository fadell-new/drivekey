import type { I18nKey } from '../../i18n';
import type {
  AccountColor,
  AccountIcon,
  AuthenticationType,
  UrlInspection,
  WebsiteCategory,
  WebsiteDetail,
  WebsiteSettingsInput,
} from '../../lib/types';

export type FieldError = { code: string; message?: string };
export type FieldErrors = Record<string, FieldError | undefined>;
export type InspectStatus = 'idle' | 'loading' | 'done' | 'error';

export interface AddWebsiteFormState {
  // Website information
  url: string;
  domain: string;
  name: string;
  category: WebsiteCategory;
  description: string;
  iconUrl: string;
  nameEdited: boolean;
  categoryEdited: boolean;
  iconEdited: boolean;
  inspectStatus: InspectStatus;
  inspection: UrlInspection | null;
  inspectErrorCode: string | null;

  // Account configuration
  accountDisplayName: string;
  usernameLabel: string;
  accountDescription: string;
  color: AccountColor;
  icon: AccountIcon;
  authType: AuthenticationType;
  password: string;
  authTypeLocked: boolean;

  // Session settings
  autoOpen: boolean;
  sessionPersistence: boolean;
  reauthNotification: boolean;

  // Security settings
  requireUnlock: boolean;
  requireAuthBeforeAutofill: boolean;
  enforceHttps: boolean;
  disableAutofill: boolean;
  clearWorkspaceOnExit: boolean;
  allowlist: string[];
  allowlistInput: string;

  // UI state
  touched: Record<string, boolean>;
  errors: FieldErrors;
  allowlistError: FieldError | null;
  domainLocked: boolean;
}

export const FIELD_IDS: Record<string, string> = {
  name: 'website-name',
  url: 'website-url',
  domain: 'website-domain',
  category: 'website-category',
  iconUrl: 'website-icon-url',
  description: 'website-description',
  domainAllowlist: 'allowlist-input',
  'account.displayName': 'account-display-name',
  'account.usernameLabel': 'account-username',
  'account.description': 'account-description',
  'account.color': 'account-color-0',
  'account.icon': 'account-icon-0',
  'credential.password': 'credential-password',
};

export const AUTH_OPTIONS: Array<{
  value: AuthenticationType;
  icon: 'window' | 'key' | 'fingerprint' | 'pen';
  labelKey: I18nKey;
  descKey: I18nKey;
}> = [
  {
    value: 'browser_session',
    icon: 'window',
    labelKey: 'add.auth.browser_session',
    descKey: 'add.auth.browser_session.desc',
  },
  {
    value: 'credential_manager',
    icon: 'key',
    labelKey: 'add.auth.credential_manager',
    descKey: 'add.auth.credential_manager.desc',
  },
  {
    value: 'passkey',
    icon: 'fingerprint',
    labelKey: 'add.auth.passkey',
    descKey: 'add.auth.passkey.desc',
  },
  {
    value: 'manual',
    icon: 'pen',
    labelKey: 'add.auth.manual',
    descKey: 'add.auth.manual.desc',
  },
];

export function defaultFormState(): AddWebsiteFormState {
  return {
    url: '',
    domain: '',
    name: '',
    category: 'other',
    description: '',
    iconUrl: '',
    nameEdited: false,
    categoryEdited: false,
    iconEdited: false,
    inspectStatus: 'idle',
    inspection: null,
    inspectErrorCode: null,
    accountDisplayName: '',
    usernameLabel: '',
    accountDescription: '',
    color: 'blue',
    icon: 'letter',
    authType: 'browser_session',
    password: '',
    authTypeLocked: false,
    autoOpen: false,
    sessionPersistence: true,
    reauthNotification: true,
    requireUnlock: true,
    requireAuthBeforeAutofill: true,
    enforceHttps: true,
    disableAutofill: false,
    clearWorkspaceOnExit: true,
    allowlist: [],
    allowlistInput: '',
    touched: {},
    errors: {},
    allowlistError: null,
    domainLocked: false,
  };
}

/** Pre-fill the form from an existing website for edit mode. */
export function formStateFromDetail(detail: WebsiteDetail): AddWebsiteFormState {
  const { website, settings, accounts } = detail;
  const account = accounts[0];
  const hasEncryptedMaterial = accounts.some((a) => a.credentialStored || a.hasSavedProfile);
  return {
    ...defaultFormState(),
    url: website.url,
    domain: website.domain,
    name: website.name,
    category: website.category,
    description: website.description ?? '',
    iconUrl: website.iconUrl ?? '',
    nameEdited: true,
    categoryEdited: true,
    iconEdited: true,
    accountDisplayName: account?.displayName ?? '',
    usernameLabel: account?.usernameLabel ?? '',
    accountDescription: account?.description ?? '',
    color: account?.color ?? 'blue',
    icon: account?.icon ?? 'letter',
    authType: account?.authenticationType ?? website.authenticationType,
    authTypeLocked: true,
    password: '',
    autoOpen: settings.autoOpen,
    sessionPersistence: settings.sessionPersistence,
    reauthNotification: settings.reauthNotification,
    requireUnlock: settings.requireUnlock,
    requireAuthBeforeAutofill: settings.requireAuthBeforeAutofill,
    enforceHttps: settings.enforceHttps,
    disableAutofill: settings.disableAutofill,
    clearWorkspaceOnExit: settings.clearWorkspaceOnExit,
    allowlist: [...settings.domainAllowlist],
    allowlistInput: '',
    domainLocked: hasEncryptedMaterial,
  };
}

export function buildSettingsInput(state: AddWebsiteFormState): WebsiteSettingsInput {
  return {
    autoOpen: state.autoOpen,
    requireUnlock: state.requireUnlock,
    requireAuthBeforeAutofill: state.requireAuthBeforeAutofill,
    enforceHttps: state.enforceHttps,
    disableAutofill: state.disableAutofill,
    clearWorkspaceOnExit: state.clearWorkspaceOnExit,
    reauthNotification: state.reauthNotification,
    sessionPersistence: state.sessionPersistence,
    domainAllowlist: state.allowlist,
  };
}

/** Map backend validation field names to form field keys. */
export function mapBackendField(field: string): string {
  switch (field) {
    case 'icon_url':
      return 'iconUrl';
    case 'domain_allowlist':
      return 'domainAllowlist';
    case 'password':
      return 'credential.password';
    default:
      return field;
  }
}
