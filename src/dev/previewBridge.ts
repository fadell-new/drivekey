// DEV-ONLY visual harness. Installed only when `import.meta.env.DEV` and no Tauri runtime is
// present, so UI screens can be reviewed and exercised in a normal browser. It is tree-shaken
// out of production builds and is NOT evidence that the Rust backend works.
import type {
  AccountView,
  AppStatus,
  AuthSession,
  CreateWebsiteInput,
  SessionAvailability,
  SessionStatus,
  UpdateAccountInput,
  UpdateWebsiteInput,
  UrlInspection,
  WebsiteCategory,
  WebsiteDetail,
  WebsiteSettings,
} from '../lib/types';
import { parseWebsiteUrl } from '../lib/validation';

declare global {
  interface Window {
    __USBKEY_PREVIEW__?: boolean;
  }
}

interface PreviewWindow {
  __TAURI_INTERNALS__?: unknown;
  __TAURI_EVENT_PLUGIN_INTERNALS__?: { unregisterListener: (event: string, eventId: number) => void };
  __USBKEY_PREVIEW__?: boolean;
}

interface PreviewError {
  code: string;
  message: string;
  field?: string;
}

function fail(code: string, message: string, field?: string): never {
  const error: PreviewError = { code, message, field };
  throw error;
}

const uid = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `id-${Math.random().toString(36).slice(2)}`;

const BRANDS: Record<string, [string, WebsiteCategory]> = {
  'github.com': ['GitHub', 'developer'],
  'gitlab.com': ['GitLab', 'developer'],
  'google.com': ['Google', 'productivity'],
  'microsoft.com': ['Microsoft', 'productivity'],
  'apple.com': ['Apple', 'productivity'],
  'amazon.com': ['Amazon', 'shopping'],
  'facebook.com': ['Facebook', 'social'],
  'x.com': ['X', 'social'],
  'notion.so': ['Notion', 'productivity'],
  'figma.com': ['Figma', 'productivity'],
  'kasikornbank.com': ['Kasikornbank', 'finance'],
  'scb.co.th': ['SCB', 'finance'],
  'shopee.co.th': ['Shopee', 'shopping'],
  'youtube.com': ['YouTube', 'entertainment'],
  'line.me': ['LINE', 'social'],
};

const defaultSettings = (): WebsiteSettings => ({
  autoOpen: false,
  requireUnlock: true,
  requireAuthBeforeAutofill: true,
  enforceHttps: true,
  disableAutofill: false,
  clearWorkspaceOnExit: true,
  reauthNotification: true,
  sessionPersistence: true,
  domainAllowlist: [],
});

function createInitialState(): { vault: AppStatus['vault']; websites: WebsiteDetail[]; pending: Set<string>; sessions: Map<string, SessionStatus> } {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const vault: AppStatus['vault'] = {
    initialized: true,
    unlocked: true,
    emergencyLocked: false,
    kdf: 'argon2id',
    memoryKib: 19456,
    timeCost: 2,
    parallelism: 1,
  };

  const ghAccountId = 'acc-github-work';
  const kbAccountId = 'acc-kbank-savings';
  const notionAccountId = 'acc-notion-personal';

  const websites: WebsiteDetail[] = [
    {
      website: {
        id: 'site-github',
        name: 'GitHub',
        url: 'https://github.com/login',
        domain: 'github.com',
        normalizedOrigin: 'https://github.com',
        category: 'developer',
        description: 'Work repositories and pull requests.',
        iconUrl: null,
        authenticationType: 'browser_session',
        autoOpen: true,
        requireVaultUnlock: true,
        requireAuthBeforeAutofill: true,
        enforceHttps: true,
        profileId: 'a1b2c3d4-profile',
        createdAt: now - 9 * day,
        updatedAt: now - 2 * day,
      },
      settings: { ...defaultSettings(), autoOpen: true, domainAllowlist: ['*.github.com'] },
      accounts: [
        {
          id: ghAccountId,
          websiteId: 'site-github',
          displayName: 'Work account',
          usernameLabel: 'fadel@example.com',
          description: 'Engineering org',
          color: 'blue',
          icon: 'shield',
          authenticationType: 'browser_session',
          profileId: 'a1b2c3d4-profile',
          credentialStored: false,
          hasSavedProfile: true,
          createdAt: now - 9 * day,
          updatedAt: now - 2 * day,
        },
      ],
      sessions: [
        {
          accountId: ghAccountId,
          profileId: 'a1b2c3d4-profile',
          availability: 'available',
          lastAuthenticatedAt: now - 2 * day,
          lastCheckedAt: now - 2 * day,
          hasSavedProfile: true,
          providerSessionValidity: 'unknown',
        },
      ],
    },
    {
      website: {
        id: 'site-kbank',
        name: 'Kasikornbank',
        url: 'https://www.kasikornbank.com/th/personal/Pages/Home.aspx',
        domain: 'www.kasikornbank.com',
        normalizedOrigin: 'https://www.kasikornbank.com',
        category: 'finance',
        description: 'Savings account and bill payments.',
        iconUrl: null,
        authenticationType: 'credential_manager',
        autoOpen: true,
        requireVaultUnlock: true,
        requireAuthBeforeAutofill: true,
        enforceHttps: true,
        profileId: null,
        createdAt: now - 5 * day,
        updatedAt: now - 5 * day,
      },
      settings: { ...defaultSettings(), autoOpen: true },
      accounts: [
        {
          id: kbAccountId,
          websiteId: 'site-kbank',
          displayName: 'Savings',
          usernameLabel: 'somchai@example.com',
          description: null,
          color: 'emerald',
          icon: 'key',
          authenticationType: 'credential_manager',
          profileId: null,
          credentialStored: true,
          hasSavedProfile: false,
          createdAt: now - 5 * day,
          updatedAt: now - 5 * day,
        },
      ],
      sessions: [
        {
          accountId: kbAccountId,
          profileId: null,
          availability: 'unknown',
          lastAuthenticatedAt: null,
          lastCheckedAt: null,
          hasSavedProfile: false,
          providerSessionValidity: 'unknown',
        },
      ],
    },
    {
      website: {
        id: 'site-notion',
        name: 'Notion',
        url: 'https://www.notion.so/login',
        domain: 'www.notion.so',
        normalizedOrigin: 'https://www.notion.so',
        category: 'productivity',
        description: null,
        iconUrl: null,
        authenticationType: 'manual',
        autoOpen: false,
        requireVaultUnlock: false,
        requireAuthBeforeAutofill: false,
        enforceHttps: true,
        profileId: null,
        createdAt: now - 1 * day,
        updatedAt: now - 1 * day,
      },
      settings: { ...defaultSettings(), requireUnlock: false, requireAuthBeforeAutofill: false },
      accounts: [
        {
          id: notionAccountId,
          websiteId: 'site-notion',
          displayName: 'Personal',
          usernameLabel: 'fadel@example.com',
          description: null,
          color: 'violet',
          icon: 'star',
          authenticationType: 'manual',
          profileId: null,
          credentialStored: false,
          hasSavedProfile: false,
          createdAt: now - 1 * day,
          updatedAt: now - 1 * day,
        },
      ],
      sessions: [
        {
          accountId: notionAccountId,
          profileId: null,
          availability: 'unavailable',
          lastAuthenticatedAt: null,
          lastCheckedAt: now - 1 * day,
          hasSavedProfile: false,
          providerSessionValidity: 'unknown',
        },
      ],
    },
  ];
  return { vault, websites, pending: new Set<string>(), sessions: new Map() };
}

function inspectSite(rawUrl: string, allowHttp: boolean): UrlInspection {
  const parsed = parseWebsiteUrl(rawUrl, allowHttp);
  if (!parsed.ok || !parsed.parsed) {
    fail(parsed.code ?? 'invalid_url', 'The website address is not valid.', 'url');
  }
  const p = parsed.parsed;
  const bare = p.domain.replace(/^www\./, '');
  const brand = BRANDS[bare];
  const label = bare
    .split('.')[0]
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return {
    input: rawUrl,
    url: p.url,
    origin: p.origin,
    domain: p.domain,
    unicodeDomain: p.unicodeDomain,
    scheme: p.scheme,
    isIdn: p.domain.split('.').some((part) => part.startsWith('xn--')),
    suggestedName: brand ? brand[0] : label,
    suggestedIconUrl: `https://${p.domain}/favicon.ico`,
    suggestedCategory: brand ? brand[1] : 'other',
    recognizedBrand: Boolean(brand),
    warnings: [
      ...(p.scheme === 'http' ? ['insecure_http'] : []),
      ...(p.domain.includes('xn--') ? ['idn_domain'] : []),
    ],
  };
}

function installPreviewBridge() {
  const previewWindow = window as unknown as PreviewWindow;
  if (previewWindow.__TAURI_INTERNALS__) return;
  previewWindow.__USBKEY_PREVIEW__ = true;

  const initialVaultState = new URLSearchParams(window.location.search).get('vault');
  const state = createInitialState();
  let masterPassword = 'usbkey-demo-password';
  if (initialVaultState === 'locked') {
    state.vault.unlocked = false;
  } else if (initialVaultState === 'setup') {
    state.vault = {
      initialized: false,
      unlocked: false,
      emergencyLocked: false,
      kdf: null,
      memoryKib: null,
      timeCost: null,
      parallelism: null,
    };
    masterPassword = '';
  } else if (initialVaultState === 'emergency') {
    state.vault.unlocked = false;
    state.vault.emergencyLocked = true;
  } else if (initialVaultState === 'empty') {
    state.websites = [];
  }

  const statusView = (): AppStatus => ({
    vault: { ...state.vault },
    usb: { connected: true, emergencyLocked: state.vault.emergencyLocked, monitored: true },
    browser: { available: true, name: 'Microsoft Edge', path: 'msedge.exe' },
  });

  const findAccount = (accountId: string) => {
    for (const detail of state.websites) {
      const account = detail.accounts.find((a) => a.id === accountId);
      if (account) return { detail, account };
    }
    return null;
  };

  const sessionFor = (detail: WebsiteDetail, accountId: string): SessionStatus => {
    let session = detail.sessions.find((s) => s.accountId === accountId);
    if (!session) {
      session = {
        accountId,
        profileId: null,
        availability: 'unknown',
        lastAuthenticatedAt: null,
        lastCheckedAt: null,
        hasSavedProfile: false,
        providerSessionValidity: 'unknown',
      };
      detail.sessions.push(session);
    }
    return session;
  };

  const toDetail = (website: WebsiteDetail, input: UpdateWebsiteInput): WebsiteDetail => {
    const saved = input.website;
    const insp = inspectSite(saved.url, !input.settings.enforceHttps);
    website.website = {
      ...website.website,
      name: saved.name.trim(),
      url: insp.url,
      domain: insp.domain,
      normalizedOrigin: insp.origin,
      category: saved.category,
      description: saved.description?.trim() || null,
      iconUrl: saved.iconUrl?.trim() || null,
      autoOpen: input.settings.autoOpen,
      requireVaultUnlock: input.settings.requireUnlock,
      requireAuthBeforeAutofill: input.settings.requireAuthBeforeAutofill,
      enforceHttps: input.settings.enforceHttps,
      updatedAt: Date.now(),
    };
    website.settings = { ...input.settings };
    return website;
  };

  async function handleCommand(command: string, args?: Record<string, unknown>): Promise<unknown> {
    if (command.startsWith('plugin:event|')) return 1;
    const input = (args?.input ?? {}) as Record<string, unknown>;
    const now = Date.now();

    switch (command) {
      case 'app_status':
        return statusView();
      case 'vault_status':
        return { ...state.vault };
      case 'usb_status':
        return statusView().usb;
      case 'browser_info':
        return statusView().browser;
      case 'vault_initialize': {
        const password = String(input.password ?? '');
        if (password.length < 10) fail('weak_master_password', 'Master password must be at least 10 characters.');
        if (state.vault.initialized) fail('vault_already_initialized', 'The Vault is already set up.');
        masterPassword = password;
        state.vault = { initialized: true, unlocked: true, emergencyLocked: false, kdf: 'argon2id', memoryKib: 19456, timeCost: 2, parallelism: 1 };
        return { ...state.vault };
      }
      case 'vault_unlock': {
        const password = String(input.password ?? '');
        if (!state.vault.initialized) fail('vault_not_initialized', 'The Vault has not been set up yet.');
        if (password !== masterPassword) fail('invalid_master_password', 'That master password is not correct.');
        state.vault.unlocked = true;
        state.vault.emergencyLocked = false;
        return { ...state.vault };
      }
      case 'vault_lock':
        state.vault.unlocked = false;
        state.pending.clear();
        return { ...state.vault };
      case 'emergency_lock':
        state.vault.unlocked = false;
        state.vault.emergencyLocked = true;
        state.pending.clear();
        return { ...state.vault };
      case 'list_websites':
        return JSON.parse(JSON.stringify(state.websites));
      case 'get_website':
        return state.websites.find((w) => w.website.id === input.websiteId) ?? fail('website_not_found', 'That website is no longer registered.');
      case 'inspect_website_url':
        return inspectSite(String(input.url ?? ''), Boolean(input.allowHttp));
      case 'validate_website': {
        const draft = input as { url?: string; name?: string; enforceHttps?: boolean; domainAllowlist?: string[] };
        try {
          inspectSite(String(draft.url ?? ''), !(draft.enforceHttps ?? true));
          return { valid: true, issues: [] };
        } catch (error) {
          const err = error as PreviewError;
          return { valid: false, issues: [{ field: 'url', code: err.code, message: err.message }] };
        }
      }
      case 'create_website': {
        const payload = input as unknown as CreateWebsiteInput;
        const insp = inspectSite(payload.website.url, !payload.settings.enforceHttps);
        if (state.websites.some((w) => w.website.domain === insp.domain)) {
          fail('duplicate_website', 'This website is already registered.', 'url');
        }
        if (payload.credential && !state.vault.unlocked) {
          fail('vault_locked', 'The Vault is locked. Unlock it with your master password to continue.');
        }
        const account: AccountView = {
          id: uid(),
          websiteId: uid(),
          displayName: payload.account.displayName.trim(),
          usernameLabel: payload.account.usernameLabel.trim(),
          description: payload.account.description?.trim() || null,
          color: payload.account.color,
          icon: payload.account.icon,
          authenticationType: payload.account.authenticationType,
          profileId: null,
          credentialStored: Boolean(payload.credential),
          hasSavedProfile: false,
          createdAt: now,
          updatedAt: now,
        };
        const detail: WebsiteDetail = {
          website: {
            id: account.websiteId,
            name: payload.website.name.trim(),
            url: insp.url,
            domain: insp.domain,
            normalizedOrigin: insp.origin,
            category: payload.website.category,
            description: payload.website.description?.trim() || null,
            iconUrl: payload.website.iconUrl?.trim() || null,
            authenticationType: payload.account.authenticationType,
            autoOpen: payload.settings.autoOpen,
            requireVaultUnlock: payload.settings.requireUnlock,
            requireAuthBeforeAutofill: payload.settings.requireAuthBeforeAutofill,
            enforceHttps: payload.settings.enforceHttps,
            profileId: null,
            createdAt: now,
            updatedAt: now,
          },
          settings: { ...payload.settings },
          accounts: [account],
          sessions: [
            {
              accountId: account.id,
              profileId: null,
              availability: 'unknown',
              lastAuthenticatedAt: null,
              lastCheckedAt: null,
              hasSavedProfile: false,
              providerSessionValidity: 'unknown',
            },
          ],
        };
        state.websites.unshift(detail);
        return detail;
      }
      case 'update_website': {
        const payload = input as unknown as UpdateWebsiteInput;
        const detail = state.websites.find((w) => w.website.id === payload.websiteId) ?? fail('website_not_found', 'That website is no longer registered.');
        if (detail.accounts[0]?.credentialStored || detail.accounts[0]?.hasSavedProfile) {
          const insp = inspectSite(payload.website.url, !payload.settings.enforceHttps);
          if (insp.domain !== detail.website.domain) {
            fail('domain_locked', 'The website address cannot be changed while encrypted data exists.', 'url');
          }
        }
        try {
          return toDetail(detail, payload);
        } catch (error) {
          const err = error as PreviewError;
          return fail(err.code, err.message, err.field);
        }
      }
      case 'update_account': {
        const payload = input as unknown as UpdateAccountInput;
        const found = findAccount(payload.accountId) ?? fail('account_not_found', 'That account no longer exists.');
        const { detail, account } = found;
        account.displayName = payload.account.displayName.trim();
        account.usernameLabel = payload.account.usernameLabel.trim();
        account.description = payload.account.description?.trim() || null;
        account.color = payload.account.color;
        account.icon = payload.account.icon;
        account.updatedAt = now;
        if (payload.credential) {
          if (account.authenticationType !== 'credential_manager') fail('credential_unexpected', 'A stored password is only supported for Credential Manager accounts.');
          if (!state.vault.unlocked) fail('vault_locked', 'The Vault is locked.');
          account.credentialStored = true;
        }
        detail.website.updatedAt = now;
        return JSON.parse(JSON.stringify(account));
      }
      case 'delete_website':
        state.websites = state.websites.filter((w) => w.website.id !== input.websiteId);
        return { deleted: true, id: input.websiteId };
      case 'launch_website': {
        const found = findAccount(String(input.accountId)) ?? fail('account_not_found', 'That account no longer exists.');
        const { detail, account } = found;
        const session = sessionFor(detail, account.id);
        if (!state.vault.unlocked && (detail.settings.requireUnlock || (account.hasSavedProfile && detail.settings.sessionPersistence))) {
          fail('vault_locked', 'The Vault is locked. Unlock it with your master password to continue.');
        }
        session.lastCheckedAt = now;
        if (account.authenticationType === 'browser_session') {
          state.pending.add(account.id);
          if (!account.hasSavedProfile) session.availability = 'pending';
        }
        return {
          launched: true,
          accountId: account.id,
          mode: account.hasSavedProfile && detail.settings.sessionPersistence ? 'savedProfile' : 'freshSession',
          browserName: 'Microsoft Edge',
        };
      }
      case 'begin_website_authentication': {
        const found = findAccount(String(input.accountId)) ?? fail('account_not_found', 'That account no longer exists.');
        const { detail, account } = found;
        if (account.authenticationType !== 'browser_session') fail('unsupported_auth_type', 'This action is not available for this authentication method.');
        if (!state.vault.unlocked) fail('vault_locked', 'The Vault is locked. Unlock it with your master password to continue.');
        const session = sessionFor(detail, account.id);
        session.availability = 'pending';
        session.lastCheckedAt = now;
        state.pending.add(account.id);
        const result: AuthSession = { sessionId: uid(), accountId: account.id, status: 'pending', startedAt: now };
        return result;
      }
      case 'save_authenticated_profile': {
        const found = findAccount(String(input.accountId)) ?? fail('account_not_found', 'That account no longer exists.');
        const { detail, account } = found;
        if (!state.vault.unlocked) fail('vault_locked', 'The Vault is locked. Unlock it with your master password to continue.');
        if (account.authenticationType !== 'browser_session') fail('unsupported_auth_type', 'This action is not available for this authentication method.');
        if (!detail.settings.sessionPersistence) fail('session_persistence_disabled', 'Session persistence is disabled for this website.');
        if (!state.pending.has(account.id)) fail('authentication_required', 'Start authentication in the dedicated browser first.');
        state.pending.delete(account.id);
        const profileId = account.profileId ?? uid();
        account.profileId = profileId;
        account.hasSavedProfile = true;
        account.updatedAt = now;
        detail.website.profileId = profileId;
        detail.website.updatedAt = now;
        const session = sessionFor(detail, account.id);
        session.profileId = profileId;
        session.availability = 'available';
        session.hasSavedProfile = true;
        session.lastAuthenticatedAt = now;
        session.lastCheckedAt = now;
        return JSON.parse(JSON.stringify(session));
      }
      case 'mark_session_unavailable': {
        const found = findAccount(String(input.accountId)) ?? fail('account_not_found', 'That account no longer exists.');
        const session = sessionFor(found.detail, found.account.id);
        const next: SessionAvailability = 'unavailable';
        session.availability = next;
        session.lastCheckedAt = now;
        return JSON.parse(JSON.stringify(session));
      }
      case 'get_session_status': {
        const found = findAccount(String(input.accountId)) ?? fail('account_not_found', 'That account no longer exists.');
        return JSON.parse(JSON.stringify(sessionFor(found.detail, found.account.id)));
      }
      case 'copy_credential_to_clipboard': {
        const found = findAccount(String(input.accountId)) ?? fail('account_not_found', 'That account no longer exists.');
        const { detail, account } = found;
        if (account.authenticationType !== 'credential_manager') fail('credential_not_applicable', 'This account does not use the Credential Manager.');
        if (detail.settings.disableAutofill) fail('autofill_disabled', 'Credential hand-off is disabled.');
      const hasRequireAuth = Boolean(detail.settings.requireAuthBeforeAutofill);
      if (!state.vault.unlocked) fail('vault_locked', 'The Vault is locked.');
      if (!account.credentialStored) fail('credential_missing', 'No password is stored for this account.');
      if (!input.targetOrigin || input.targetOrigin !== detail.website.normalizedOrigin) {
        fail('origin_mismatch', 'Credentials can only be handed off on the exact registered website origin.');
      }
      if (!detail.website.normalizedOrigin.startsWith('https://')) {
        fail('insecure_origin', 'Credential hand-off is disabled for websites that do not use HTTPS.');
      }
      if (hasRequireAuth && !input.masterPassword) fail('reauth_required', 'Re-enter your master password.');
      if (input.masterPassword && input.masterPassword !== masterPassword) fail('invalid_master_password', 'That master password is not correct.');
      return { copied: true, clearAfterSeconds: 30 };
      }
      case 'clear_temporary_workspaces':
        state.pending.clear();
        return { cleared: 0 };
      case 'create_account':
      case 'remove_account':
        fail('invalid_input', 'Account management is not simulated in the preview harness.');
        break;
      default:
        fail('unknown', `Preview bridge does not implement ${command}.`);
    }
  }

  const callbacks = new Map<number, unknown>();
  let callbackId = 0;

  previewWindow.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: () => undefined,
  };

  previewWindow.__TAURI_INTERNALS__ = {
    invoke: (command: string, args?: Record<string, unknown>) => handleCommand(command, args),
    transformCallback: (callback: unknown) => {
      callbackId += 1;
      callbacks.set(callbackId, callback);
      return callbackId;
    },
    convertFileSrc: (filePath: string) => filePath,
    unregisterListener: () => undefined,
    metadata: {
      currentWindow: { label: 'main' },
      currentWebview: { windowLabel: 'main', label: 'main' },
    },
  };
}

export { installPreviewBridge };
