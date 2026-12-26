// Shared frontend types mirroring the Rust DTOs (serde camelCase). No secrets are ever part of
// any response type.

export type WebsiteCategory =
  | 'productivity'
  | 'developer'
  | 'finance'
  | 'social'
  | 'shopping'
  | 'entertainment'
  | 'education'
  | 'government'
  | 'healthcare'
  | 'other';

export const WEBSITE_CATEGORIES: WebsiteCategory[] = [
  'productivity',
  'developer',
  'finance',
  'social',
  'shopping',
  'entertainment',
  'education',
  'government',
  'healthcare',
  'other',
];

export type AuthenticationType = 'browser_session' | 'credential_manager' | 'passkey' | 'manual';
export const AUTHENTICATION_TYPES: AuthenticationType[] = [
  'browser_session',
  'credential_manager',
  'passkey',
  'manual',
];

export type SessionAvailability = 'unknown' | 'pending' | 'available' | 'unavailable' | 'expired';

export type AccountColor = 'blue' | 'violet' | 'emerald' | 'amber' | 'rose' | 'slate';
export const ACCOUNT_COLORS: AccountColor[] = ['blue', 'violet', 'emerald', 'amber', 'rose', 'slate'];

export type AccountIcon = 'letter' | 'user' | 'shield' | 'star' | 'key' | 'globe';
export const ACCOUNT_ICONS: AccountIcon[] = ['letter', 'user', 'shield', 'star', 'key', 'globe'];

export interface AppError {
  code: string;
  message: string;
  field?: string;
  details?: Record<string, unknown>;
}

export interface ValidationIssue {
  field: string;
  code: string;
  message: string;
}

export interface UrlInspection {
  input: string;
  url: string;
  origin: string;
  domain: string;
  unicodeDomain: string;
  scheme: string;
  isIdn: boolean;
  suggestedName: string;
  suggestedIconUrl: string;
  suggestedCategory: WebsiteCategory;
  recognizedBrand: boolean;
  warnings: string[];
}

export interface WebsiteDraft {
  name: string;
  url: string;
  category: WebsiteCategory;
  description?: string | null;
  iconUrl?: string | null;
  enforceHttps: boolean;
  domainAllowlist: string[];
}

export interface NormalizedWebsite {
  name: string;
  url: string;
  origin: string;
  domain: string;
  unicodeDomain: string;
  category: WebsiteCategory;
  description?: string | null;
  iconUrl?: string | null;
  enforceHttps: boolean;
  domainAllowlist: string[];
}

export interface ValidationReport {
  valid: boolean;
  issues: ValidationIssue[];
  normalized?: NormalizedWebsite;
  duplicateOf?: string;
}

export interface WebsiteProfile {
  id: string;
  name: string;
  url: string;
  domain: string;
  normalizedOrigin: string;
  category: WebsiteCategory;
  description?: string | null;
  iconUrl?: string | null;
  authenticationType: AuthenticationType;
  autoOpen: boolean;
  requireVaultUnlock: boolean;
  requireAuthBeforeAutofill: boolean;
  enforceHttps: boolean;
  profileId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface WebsiteSettings {
  autoOpen: boolean;
  requireUnlock: boolean;
  requireAuthBeforeAutofill: boolean;
  enforceHttps: boolean;
  disableAutofill: boolean;
  clearWorkspaceOnExit: boolean;
  reauthNotification: boolean;
  sessionPersistence: boolean;
  domainAllowlist: string[];
}

export interface AccountView {
  id: string;
  websiteId: string;
  displayName: string;
  usernameLabel: string;
  description?: string | null;
  color: AccountColor;
  icon: AccountIcon;
  authenticationType: AuthenticationType;
  profileId?: string | null;
  credentialStored: boolean;
  hasSavedProfile: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SessionStatus {
  accountId: string;
  profileId?: string | null;
  availability: SessionAvailability;
  lastAuthenticatedAt?: number | null;
  lastCheckedAt?: number | null;
  hasSavedProfile: boolean;
  providerSessionValidity: 'unknown';
}

export interface WebsiteDetail {
  website: WebsiteProfile;
  settings: WebsiteSettings;
  accounts: AccountView[];
  sessions: SessionStatus[];
}

export interface VaultStatus {
  initialized: boolean;
  unlocked: boolean;
  emergencyLocked: boolean;
  kdf?: string | null;
  memoryKib?: number | null;
  timeCost?: number | null;
  parallelism?: number | null;
}

export interface UsbStatus {
  connected: boolean;
  emergencyLocked: boolean;
  monitored: boolean;
}

export interface BrowserInfo {
  available: boolean;
  name?: string | null;
  path?: string | null;
}

export interface AppStatus {
  vault: VaultStatus;
  usb: UsbStatus;
  browser: BrowserInfo;
}

export interface LaunchResult {
  launched: boolean;
  accountId: string;
  mode: 'savedProfile' | 'freshSession';
  browserName?: string | null;
}

export interface AuthSession {
  sessionId: string;
  accountId: string;
  status: 'pending';
  startedAt: number;
}

export interface DeleteResult {
  deleted: boolean;
  id: string;
}

export interface CopyCredentialResult {
  copied: boolean;
  clearAfterSeconds: number;
}

export interface ClearWorkspacesResult {
  cleared: number;
}

// ---- Command payloads ----

export interface WebsiteFieldsInput {
  name: string;
  url: string;
  category: WebsiteCategory;
  description?: string | null;
  iconUrl?: string | null;
}

export interface AccountFieldsInput {
  displayName: string;
  usernameLabel: string;
  description?: string | null;
  color: AccountColor;
  icon: AccountIcon;
}

export interface AccountCreateInput extends AccountFieldsInput {
  authenticationType: AuthenticationType;
}

export interface CredentialInput {
  password: string;
}

export interface WebsiteSettingsInput {
  autoOpen: boolean;
  requireUnlock: boolean;
  requireAuthBeforeAutofill: boolean;
  enforceHttps: boolean;
  disableAutofill: boolean;
  clearWorkspaceOnExit: boolean;
  reauthNotification: boolean;
  sessionPersistence: boolean;
  domainAllowlist: string[];
}

export interface CreateWebsiteInput {
  website: WebsiteFieldsInput;
  account: AccountCreateInput;
  credential?: CredentialInput | null;
  settings: WebsiteSettingsInput;
}

export interface UpdateWebsiteInput {
  websiteId: string;
  website: WebsiteFieldsInput;
  settings: WebsiteSettingsInput;
  account?: UpdateAccountInput | null;
}

export interface CreateAccountInput {
  websiteId: string;
  account: AccountCreateInput;
  credential?: CredentialInput | null;
}

export interface UpdateAccountInput {
  accountId: string;
  account: AccountFieldsInput;
  credential?: CredentialInput | null;
}

export interface CopyCredentialInput {
  accountId: string;
  targetOrigin: string;
  masterPassword?: string | null;
}

export interface QuickLaunchItem {
  website: WebsiteDetail;
  account: AccountView;
}
