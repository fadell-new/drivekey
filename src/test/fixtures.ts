import type {
  AccountView,
  AppStatus,
  BrowserInfo,
  SessionStatus,
  UrlInspection,
  UsbStatus,
  VaultStatus,
  WebsiteDetail,
  WebsiteSettings,
} from '../lib/types';

export const NOW = 1_790_000_000_000;

export function makeVault(overrides: Partial<VaultStatus> = {}): VaultStatus {
  return {
    initialized: true,
    unlocked: true,
    emergencyLocked: false,
    kdf: 'argon2id',
    memoryKib: 19456,
    timeCost: 2,
    parallelism: 1,
    ...overrides,
  };
}

export function makeStatus(
  overrides: {
    vault?: Partial<VaultStatus>;
    usb?: Partial<UsbStatus>;
    browser?: Partial<BrowserInfo>;
  } = {},
): AppStatus {
  return {
    vault: makeVault(overrides.vault),
    usb: { connected: true, emergencyLocked: false, monitored: true, ...overrides.usb },
    browser: { available: true, name: 'Microsoft Edge', path: 'msedge', ...overrides.browser },
  };
}

export const githubInspection: UrlInspection = {
  input: 'github.com',
  url: 'https://github.com/',
  origin: 'https://github.com',
  domain: 'github.com',
  unicodeDomain: 'github.com',
  scheme: 'https',
  isIdn: false,
  suggestedName: 'GitHub',
  suggestedIconUrl: 'https://github.com/favicon.ico',
  suggestedCategory: 'developer',
  recognizedBrand: true,
  warnings: [],
};

export const unknownSiteInspection: UrlInspection = {
  input: 'my-bank.example.org',
  url: 'https://my-bank.example.org/',
  origin: 'https://my-bank.example.org',
  domain: 'my-bank.example.org',
  unicodeDomain: 'my-bank.example.org',
  scheme: 'https',
  isIdn: false,
  suggestedName: 'My Bank',
  suggestedIconUrl: 'https://my-bank.example.org/favicon.ico',
  suggestedCategory: 'other',
  recognizedBrand: false,
  warnings: [],
};

export const defaultSettings: WebsiteSettings = {
  autoOpen: false,
  requireUnlock: true,
  requireAuthBeforeAutofill: true,
  enforceHttps: true,
  disableAutofill: false,
  clearWorkspaceOnExit: true,
  reauthNotification: true,
  sessionPersistence: true,
  domainAllowlist: [],
};

export function makeAccount(overrides: Partial<AccountView> = {}): AccountView {
  return {
    id: 'acc-1',
    websiteId: 'site-1',
    displayName: 'Work account',
    usernameLabel: 'fadel@example.com',
    description: null,
    color: 'blue',
    icon: 'shield',
    authenticationType: 'browser_session',
    profileId: null,
    credentialStored: false,
    hasSavedProfile: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeSession(overrides: Partial<SessionStatus> = {}): SessionStatus {
  return {
    accountId: 'acc-1',
    profileId: null,
    availability: 'unknown',
    lastAuthenticatedAt: null,
    lastCheckedAt: null,
    hasSavedProfile: false,
    providerSessionValidity: 'unknown',
    ...overrides,
  };
}

export function makeDetail(
  overrides: {
    detail?: Partial<Omit<WebsiteDetail, 'website' | 'accounts' | 'sessions'>>;
    website?: Partial<WebsiteDetail['website']>;
    account?: Partial<AccountView>;
    session?: Partial<SessionStatus>;
  } = {},
): WebsiteDetail {
  const account = makeAccount({ id: 'acc-1', websiteId: 'site-1', ...overrides.account });
  return {
    website: {
      id: 'site-1',
      name: 'GitHub',
      url: 'https://github.com/login',
      domain: 'github.com',
      normalizedOrigin: 'https://github.com',
      category: 'developer',
      description: 'Work repositories',
      iconUrl: null,
      authenticationType: account.authenticationType,
      autoOpen: true,
      requireVaultUnlock: true,
      requireAuthBeforeAutofill: true,
      enforceHttps: true,
      profileId: account.profileId,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides.website,
    },
    settings: { ...defaultSettings, ...(overrides.detail?.settings ?? {}) },
    accounts: [account],
    sessions: [
      makeSession({
        accountId: account.id,
        profileId: account.profileId,
        hasSavedProfile: account.hasSavedProfile,
        ...overrides.session,
      }),
    ],
  };
}
