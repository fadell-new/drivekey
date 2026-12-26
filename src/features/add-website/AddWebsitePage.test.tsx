import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../lib/api';
import { parseWebsiteUrl } from '../../lib/validation';
import { renderWithProviders } from '../../test/utils';
import { UnlockDialog } from '../vault/UnlockDialog';
import {
  defaultSettings,
  githubInspection,
  makeAccount,
  makeDetail,
  makeSession,
  makeStatus,
  makeVault,
  unknownSiteInspection,
} from '../../test/fixtures';
import { AddWebsitePage } from './AddWebsitePage';

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    isTauriRuntime: () => false,
    api: {
      inspectWebsiteUrl: vi.fn(),
      validateWebsite: vi.fn(),
      createWebsite: vi.fn(),
      updateWebsite: vi.fn(),
      deleteWebsite: vi.fn(),
      getWebsite: vi.fn(),
      listWebsites: vi.fn(),
      createAccount: vi.fn(),
      updateAccount: vi.fn(),
      removeAccount: vi.fn(),
      getSessionStatus: vi.fn(),
      markSessionUnavailable: vi.fn(),
      launchWebsite: vi.fn(),
      beginWebsiteAuthentication: vi.fn(),
      saveAuthenticatedProfile: vi.fn(),
      vaultStatus: vi.fn(),
      vaultInitialize: vi.fn(),
      vaultUnlock: vi.fn(),
      vaultLock: vi.fn(),
      emergencyLock: vi.fn(),
      usbStatus: vi.fn(),
      browserInfo: vi.fn(),
      appStatus: vi.fn(),
      copyCredentialToClipboard: vi.fn(),
      clearTemporaryWorkspaces: vi.fn(),
    },
  };
});

function mockDefaultInspection() {
  vi.mocked(api.inspectWebsiteUrl).mockImplementation(async (url, allowHttp) => {
    const parsed = parseWebsiteUrl(url, allowHttp ?? false);
    if (!parsed.ok || !parsed.parsed) {
      throw { code: parsed.code ?? 'invalid_url', message: 'Invalid URL' };
    }
    const p = parsed.parsed;
    return {
      ...unknownSiteInspection,
      input: url,
      url: p.url,
      origin: p.origin,
      domain: p.domain,
      unicodeDomain: p.unicodeDomain,
      scheme: p.scheme,
      suggestedName: 'Example',
      suggestedIconUrl: `https://${p.domain}/favicon.ico`,
      warnings: p.scheme === 'http' ? ['insecure_http'] : [],
    };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockDefaultInspection();
  vi.mocked(api.appStatus).mockResolvedValue(makeStatus());
  vi.mocked(api.listWebsites).mockResolvedValue([]);
});

async function renderPage(props: Partial<React.ComponentProps<typeof AddWebsitePage>> = {}) {
  const user = userEvent.setup();
  const onNavigate = vi.fn();
  const view = renderWithProviders(
    <>
      <AddWebsitePage onNavigate={onNavigate} {...props} />
      <UnlockDialog />
    </>,
  );
  await screen.findByRole('heading', { name: props.editDetail ? 'Edit website' : 'Add a website' });
  return { user, onNavigate, ...view };
}

async function fillMinimal(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Website name'), 'Example');
  await user.type(screen.getByLabelText('Website URL'), 'https://example.com');
  await user.type(screen.getByLabelText('Account display name'), 'Personal');
  await user.type(screen.getByLabelText('Username or email'), 'me@example.com');
}

describe('AddWebsitePage', () => {
  it('renders the empty form with Browser session selected and live preview', async () => {
    await renderPage();
    expect(screen.getByRole('radio', { name: /Browser session/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /Credential manager/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByLabelText('Website name')).toHaveValue('');
    expect(screen.getByLabelText('Website URL')).toHaveValue('');
    expect(screen.getByLabelText('Domain')).toHaveValue('');
    expect(screen.getByRole('heading', { name: 'Live preview' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Inspect/ })).toBeInTheDocument();
    const preview = screen.getByRole('complementary', { name: 'Live preview' });
    expect(within(preview).getByText('Preview only. A name, favicon or domain is not proof of identity — check the normalized origin.')).toBeInTheDocument();
  });

  it('inspects a recognized URL and fills suggestions while keeping the preview live', async () => {
    vi.mocked(api.inspectWebsiteUrl).mockResolvedValue(githubInspection);
    const { user } = await renderPage();
    await user.type(screen.getByLabelText('Website URL'), 'github.com');
    await user.click(screen.getByRole('button', { name: /Inspect/ }));

    expect(await screen.findByText(/Recognized in the built-in directory/)).toBeInTheDocument();
    expect(api.inspectWebsiteUrl).toHaveBeenCalledWith('github.com', false);
    expect(screen.getByLabelText('Website name')).toHaveValue('GitHub');
    expect(screen.getByLabelText('Domain')).toHaveValue('github.com');
    expect(screen.getByLabelText('Category')).toHaveValue('developer');

    const preview = screen.getByRole('complementary', { name: 'Live preview' });
    expect(within(preview).getByText('GitHub')).toBeInTheDocument();
    expect(within(preview).getAllByText('https://github.com/').length).toBeGreaterThan(0);
    expect(within(preview).getByText('Developer')).toBeInTheDocument();
  });

  it('shows the not-recognized state for a valid unknown site', async () => {
    vi.mocked(api.inspectWebsiteUrl).mockResolvedValue(unknownSiteInspection);
    const { user } = await renderPage();
    await user.type(screen.getByLabelText('Website URL'), 'my-bank.example.org');
    await user.click(screen.getByRole('button', { name: /Inspect/ }));

    expect(await screen.findByText(/Valid address\. No directory match/)).toBeInTheDocument();
    expect(screen.getByLabelText('Website name')).toHaveValue('My Bank');
    expect(screen.getByLabelText('Category')).toHaveValue('other');
  });

  it('shows an inline field error when inspection rejects a dangerous URL', async () => {
    vi.mocked(api.inspectWebsiteUrl).mockRejectedValue({
      code: 'unsupported_scheme',
      message: 'Only http and https website addresses are supported.',
    });
    const { user } = await renderPage();
    const urlInput = screen.getByLabelText('Website URL');
    await user.type(urlInput, 'javascript:alert(1)');
    await user.click(screen.getByRole('button', { name: /Inspect/ }));

    expect(
      await screen.findByText(/Only http and https addresses are supported/),
    ).toBeInTheDocument();
    expect(urlInput).toHaveAttribute('aria-invalid', 'true');
  });

  it('blocks submission and reports every missing required field', async () => {
    const { user } = await renderPage();
    await user.click(screen.getByRole('button', { name: 'Save website' }));

    expect(await screen.findByText('Enter a website name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a website address.')).toBeInTheDocument();
    expect(screen.getByText('Enter an account display name.')).toBeInTheDocument();
    expect(screen.getByText('Enter the username or email used for this account.')).toBeInTheDocument();
    expect(screen.getByText('4 field issue(s)')).toBeInTheDocument();
    expect(api.createWebsite).not.toHaveBeenCalled();
  });

  it('requires a password for Credential manager and shows Vault readiness', async () => {
    const { user } = await renderPage();
    await user.click(screen.getByRole('radio', { name: /Credential manager/ }));

    expect(await screen.findByLabelText('Password')).toBeInTheDocument();
    expect(
      await screen.findByText('Vault unlocked — the password will be encrypted when you save.'),
    ).toBeInTheDocument();

    await fillMinimal(user);
    await user.click(screen.getByRole('button', { name: 'Save website' }));
    expect(
      await screen.findByText('Enter the password to store in the encrypted Vault.'),
    ).toBeInTheDocument();
    expect(api.createWebsite).not.toHaveBeenCalled();
  });

  it('selects Passkey and explains authenticator compatibility without a password field', async () => {
    const { user } = await renderPage();
    await user.click(screen.getByRole('radio', { name: /Passkey/ }));
    expect(await screen.findByText('Passkey stays with your authenticator')).toBeInTheDocument();
    expect(screen.getByText('Nothing secret is stored in the Vault for this method')).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    const preview = screen.getByRole('complementary', { name: 'Live preview' });
    expect(within(preview).getByText('Passkey / WebAuthn')).toBeInTheDocument();
  });

  it('validates allowlist entries, chips them, and reflects them in the preview', async () => {
    const { user } = await renderPage();
    const input = screen.getByLabelText('Domain allowlist');
    await user.type(input, 'bad host{Enter}');
    expect(
      await screen.findByText('Enter a valid domain name, for example example.com.'),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');

    await user.clear(input);
    await user.type(input, 'Accounts.Google.com{Enter}');
    expect(await screen.findByRole('button', { name: 'Remove accounts.google.com' })).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('aria-invalid', 'false');

    const preview = screen.getByRole('complementary', { name: 'Live preview' });
    expect(within(preview).getAllByText('1 allowlisted domain').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Remove accounts.google.com' }));
    expect(screen.queryByRole('button', { name: 'Remove accounts.google.com' })).not.toBeInTheDocument();
  });

  it('toggling HTTPS enforcement re-inspects with HTTP allowed and warns in the preview', async () => {
    const { user } = await renderPage();
    await user.type(screen.getByLabelText('Website URL'), 'http://example.com');
    await user.click(screen.getByRole('switch', { name: 'Enforce HTTPS' }));

    await waitFor(() =>
      expect(api.inspectWebsiteUrl).toHaveBeenCalledWith('http://example.com', true),
    );
    expect(await screen.findByText('HTTP — not secure')).toBeInTheDocument();
    expect(
      screen.getByText(/HTTPS enforcement is off\. Traffic and future profile data/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Enforce HTTPS' }));
    await waitFor(() =>
      expect(api.inspectWebsiteUrl).toHaveBeenCalledWith('http://example.com', false),
    );
    expect(
      await screen.findByText('HTTPS is required. Use an https:// address.'),
    ).toBeInTheDocument();
  });

  it('saves a full Credential manager website and sends normalized settings', async () => {
    vi.mocked(api.inspectWebsiteUrl).mockResolvedValue(githubInspection);
    const created = makeDetail({
      account: {
        displayName: 'Work account',
        usernameLabel: 'fadel@example.com',
        color: 'emerald',
        authenticationType: 'credential_manager',
        credentialStored: true,
      },
      website: { name: 'GitHub', authenticationType: 'credential_manager' },
    });
    vi.mocked(api.createWebsite).mockResolvedValue(created);
    const { user, onNavigate } = await renderPage();

    await user.type(screen.getByLabelText('Website URL'), 'github.com');
    await user.click(screen.getByRole('button', { name: /Inspect/ }));
    await screen.findByText(/Recognized in the built-in directory/);

    await user.type(screen.getByLabelText('Account display name'), 'Work account');
    await user.type(screen.getByLabelText('Username or email'), 'fadel@example.com');
    await user.click(screen.getByRole('radio', { name: /Credential manager/ }));
    await user.type(await screen.findByLabelText('Password'), 's3cret-pass!');
    await user.click(screen.getByRole('radio', { name: 'Emerald' }));

    const allowInput = screen.getByLabelText('Domain allowlist');
    await user.type(allowInput, 'accounts.google.com{Enter}');

    await user.click(screen.getByRole('switch', { name: 'Auto-open website' }));
    await user.click(screen.getByRole('switch', { name: 'Disable credential autofill' }));

    const preview = screen.getByRole('complementary', { name: 'Live preview' });
    expect(within(preview).getByText('Work account')).toBeInTheDocument();
    expect(within(preview).getByText('Credential manager')).toBeInTheDocument();
    expect(within(preview).getAllByText('Credential hand-off disabled').length).toBeGreaterThan(0);
    expect(within(preview).getAllByText('1 allowlisted domain').length).toBeGreaterThan(0);
    expect(within(preview).queryByText('s3cret-pass!')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save website' }));

    expect(await screen.findByRole('heading', { name: 'Website saved' })).toBeInTheDocument();
    expect(api.createWebsite).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(api.createWebsite).mock.calls[0][0];
    expect(payload.website).toEqual({
      name: 'GitHub',
      url: 'github.com',
      category: 'developer',
      description: null,
      iconUrl: null,
    });
    expect(payload.account).toEqual({
      displayName: 'Work account',
      usernameLabel: 'fadel@example.com',
      description: null,
      color: 'emerald',
      icon: 'letter',
      authenticationType: 'credential_manager',
    });
    expect(payload.credential).toEqual({ password: 's3cret-pass!' });
    expect(payload.settings).toEqual({
      autoOpen: true,
      requireUnlock: true,
      requireAuthBeforeAutofill: true,
      enforceHttps: true,
      disableAutofill: true,
      clearWorkspaceOnExit: true,
      reauthNotification: true,
      sessionPersistence: true,
      domainAllowlist: ['accounts.google.com'],
    });
    expect(document.body.textContent).not.toContain('s3cret-pass!');

    await user.click(screen.getByRole('button', { name: 'View in registry' }));
    expect(onNavigate).toHaveBeenCalledWith({ name: 'registry' });
  });

  it('maps a backend duplicate_website error onto the URL field', async () => {
    vi.mocked(api.createWebsite).mockRejectedValue({
      code: 'duplicate_website',
      message: 'This website is already registered.',
      field: 'url',
    });
    const { user } = await renderPage();
    await fillMinimal(user);
    await user.click(screen.getByRole('button', { name: 'Save website' }));

    expect(await screen.findByText('Could not save the website')).toBeInTheDocument();
    expect((await screen.findAllByText('This website is already registered.')).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Website URL')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('heading', { name: 'Website saved' })).not.toBeInTheDocument();
  });

  it('surfaces vault_locked with an inline unlock flow and clears it after unlocking', async () => {
    vi.mocked(api.appStatus)
      .mockResolvedValueOnce(makeStatus({ vault: { unlocked: false } }))
      .mockResolvedValue(makeStatus());
    vi.mocked(api.createWebsite).mockRejectedValueOnce({
      code: 'vault_locked',
      message: 'The Vault is locked.',
    });
    vi.mocked(api.vaultUnlock).mockResolvedValue(makeVault());
    const { user } = await renderPage();

    await user.click(screen.getByRole('radio', { name: /Credential manager/ }));
    expect(
      await screen.findByText('The Vault is locked. Unlock it before saving this credential.'),
    ).toBeInTheDocument();

    await fillMinimal(user);
    await user.type(screen.getByLabelText('Password'), 's3cret-pass!');
    await user.click(screen.getByRole('button', { name: 'Save website' }));

    expect(await screen.findByText('Could not save the website')).toBeInTheDocument();
    const unlockButtons = screen.getAllByRole('button', { name: 'Unlock Vault' });
    await user.click(unlockButtons[0]);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Unlock the Vault' })).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Master password'), 'correct horse battery');
    await user.click(within(dialog).getByRole('button', { name: 'Unlock Vault' }));

    await waitFor(() => expect(api.vaultUnlock).toHaveBeenCalledWith('correct horse battery'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      await screen.findByText('Vault unlocked — the password will be encrypted when you save.'),
    ).toBeInTheDocument();
  });

  it('edits an existing website: locks domain and auth type, keeps the stored credential', async () => {
    const existing = makeDetail({
      website: {
        name: 'Kasikornbank',
        url: 'https://www.kasikornbank.com/th/personal/',
        domain: 'www.kasikornbank.com',
        normalizedOrigin: 'https://www.kasikornbank.com',
        category: 'finance',
        description: 'Savings account',
        autoOpen: true,
        authenticationType: 'credential_manager',
      },
      account: {
        displayName: 'Savings',
        usernameLabel: 'somchai@example.com',
        description: 'Primary',
        color: 'emerald',
        icon: 'key',
        authenticationType: 'credential_manager',
        credentialStored: true,
      },
      detail: { settings: { ...defaultSettings, autoOpen: true } },
    });
    const updated = makeDetail({
      website: { ...existing.website },
      account: { ...existing.accounts[0], displayName: 'Savings 2' },
      detail: { settings: { ...defaultSettings, autoOpen: true } },
    });
    vi.mocked(api.updateWebsite).mockResolvedValue(updated);

    const { user } = await renderPage({ editDetail: existing });

    expect(screen.getByLabelText('Website URL')).toBeDisabled();
    expect(screen.getByLabelText('Domain')).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Credential manager/ })).toBeDisabled();
    expect(screen.getByText('Credential stored in the Vault.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Authentication method is fixed after the website is created. Remove the website to choose a different method.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveAttribute(
      'placeholder',
      'Leave blank to keep the stored password',
    );

    const displayName = screen.getByLabelText('Account display name');
    await user.clear(displayName);
    await user.type(displayName, 'Savings 2');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('heading', { name: 'Website saved' })).toBeInTheDocument();
    // One transactional command carries website + settings + account.
    expect(api.updateWebsite).toHaveBeenCalledTimes(1);
    expect(api.updateAccount).not.toHaveBeenCalled();
    expect(api.getWebsite).not.toHaveBeenCalled();
    const websitePayload = vi.mocked(api.updateWebsite).mock.calls[0][0];
    expect(websitePayload.websiteId).toBe('site-1');
    expect(websitePayload.website.name).toBe('Kasikornbank');
    expect(websitePayload.settings.autoOpen).toBe(true);
    expect(websitePayload.account).toEqual({
      accountId: 'acc-1',
      account: {
        displayName: 'Savings 2',
        usernameLabel: 'somchai@example.com',
        description: 'Primary',
        color: 'emerald',
        icon: 'key',
      },
      credential: null,
    });
    expect(screen.getByText('Your changes to Kasikornbank were saved.')).toBeInTheDocument();
  });

  it('displays session metadata for an existing login-enabled website', async () => {
    const lastAuth = 1_790_000_000_000;
    const existing = makeDetail({
      website: { authenticationType: 'browser_session' },
      account: {
        displayName: 'Work account',
        authenticationType: 'browser_session',
        hasSavedProfile: true,
        profileId: 'a1b2c3d4-profile',
      },
      session: {
        availability: 'available',
        profileId: 'a1b2c3d4-profile',
        hasSavedProfile: true,
        lastAuthenticatedAt: lastAuth,
        lastCheckedAt: lastAuth,
      },
    });
    renderWithProviders(<AddWebsitePage editDetail={existing} onNavigate={vi.fn()} />);
    await screen.findByRole('heading', { name: 'Edit website' });
    expect(screen.getByText('Profile saved locally')).toBeInTheDocument();
    expect(screen.getByText('Associated profile a1b2c3d4…')).toBeInTheDocument();
    expect(screen.queryByText('Not yet authenticated through USB KEY')).not.toBeInTheDocument();
    // Passkey-style unused fixture helper sanity (keeps fixtures tree-shake stable).
    expect(makeAccount).toBeTypeOf('function');
    expect(makeSession).toBeTypeOf('function');
  });
});
