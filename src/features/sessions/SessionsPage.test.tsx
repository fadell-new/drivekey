import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../lib/api';
import { renderWithProviders } from '../../test/utils';
import { defaultSettings, makeDetail, makeStatus } from '../../test/fixtures';
import { SessionsPage } from './SessionsPage';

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

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.appStatus).mockResolvedValue(makeStatus());
  vi.mocked(api.listWebsites).mockResolvedValue([]);
});

function credentialDetail() {
  return makeDetail({
    website: {
      name: 'Kasikornbank',
      domain: 'www.kasikornbank.com',
      normalizedOrigin: 'https://www.kasikornbank.com',
      url: 'https://www.kasikornbank.com/login',
      category: 'finance',
      authenticationType: 'credential_manager',
    },
    account: {
      displayName: 'Savings',
      usernameLabel: 'somchai@example.com',
      authenticationType: 'credential_manager',
      credentialStored: true,
    },
    detail: { settings: { ...defaultSettings, requireAuthBeforeAutofill: true } },
  });
}

describe('SessionsPage', () => {
  it('shows an explicit error state with retry instead of the empty state when loading fails', async () => {
    vi.mocked(api.listWebsites).mockRejectedValueOnce({
      code: 'usb_disconnected',
      message: 'The USB key has been disconnected.',
    });
    const user = userEvent.setup();
    renderWithProviders(<SessionsPage onNavigate={vi.fn()} />);

    expect(
      await screen.findByText('The USB key has been disconnected. Reconnect it and unlock the Vault.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('No accounts yet')).not.toBeInTheDocument();

    vi.mocked(api.listWebsites).mockResolvedValue([credentialDetail()]);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Savings')).toBeInTheDocument();
  });

  it('copies a credential only through the explicit re-authentication dialog', async () => {
    vi.mocked(api.listWebsites).mockResolvedValue([credentialDetail()]);
    vi.mocked(api.copyCredentialToClipboard).mockResolvedValue({
      copied: true,
      clearAfterSeconds: 30,
    });
    const user = userEvent.setup();
    renderWithProviders(<SessionsPage onNavigate={vi.fn()} />);
    await screen.findByText('Savings');

    await user.click(
      screen.getByRole('button', { name: 'Copy password — Savings (Kasikornbank)' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Copy password to clipboard' })).toBeInTheDocument();
    expect(
      within(dialog).getByText(/will be copied for the exact origin https:\/\/www\.kasikornbank\.com/),
    ).toBeInTheDocument();
    expect(api.copyCredentialToClipboard).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Master password'), 'correct horse battery');
    await user.click(within(dialog).getByRole('button', { name: 'Copy password' }));

    await waitFor(() =>
      expect(api.copyCredentialToClipboard).toHaveBeenCalledWith({
        accountId: 'acc-1',
        targetOrigin: 'https://www.kasikornbank.com',
        masterPassword: 'correct horse battery',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      await screen.findByText(
        'Password copied to the clipboard. Paste it into the sign-in page; it clears in 30 seconds if unchanged.',
      ),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('correct horse battery');
  });

  it('keeps the credential dialog open and localizes backend errors', async () => {
    vi.mocked(api.listWebsites).mockResolvedValue([credentialDetail()]);
    vi.mocked(api.copyCredentialToClipboard).mockRejectedValue({
      code: 'invalid_master_password',
      message: 'That master password is not correct.',
    });
    const user = userEvent.setup();
    renderWithProviders(<SessionsPage onNavigate={vi.fn()} />);
    await screen.findByText('Savings');

    await user.click(
      screen.getByRole('button', { name: 'Copy password — Savings (Kasikornbank)' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Copy password' }));
    expect(
      await within(dialog).findByText('Re-enter your master password to authorise this credential hand-off.'),
    ).toBeInTheDocument();
    expect(api.copyCredentialToClipboard).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Master password'), 'wrong password');
    await user.click(within(dialog).getByRole('button', { name: 'Copy password' }));
    expect(await within(dialog).findByText('That master password is not correct.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('supports pending-profile save and mark-unavailable flows with contextual labels', async () => {
    const pending = makeDetail({
      website: { name: 'GitHub', authenticationType: 'browser_session' },
      account: { authenticationType: 'browser_session', hasSavedProfile: false },
      session: { availability: 'pending', hasSavedProfile: false },
    });
    const available = makeDetail({
      website: { id: 'site-2', name: 'GitLab', authenticationType: 'browser_session' },
      account: { id: 'acc-2', websiteId: 'site-2', authenticationType: 'browser_session', hasSavedProfile: true },
      session: { accountId: 'acc-2', availability: 'available', hasSavedProfile: true, lastAuthenticatedAt: 1_790_000_000_000 },
    });
    vi.mocked(api.listWebsites).mockResolvedValue([pending, available]);
    vi.mocked(api.saveAuthenticatedProfile).mockResolvedValue({
      ...pending.sessions[0],
      availability: 'available',
      hasSavedProfile: true,
    });
    vi.mocked(api.markSessionUnavailable).mockResolvedValue({
      ...available.sessions[0],
      availability: 'unavailable',
    });
    const user = userEvent.setup();
    renderWithProviders(<SessionsPage onNavigate={vi.fn()} />);
    expect(
      (await screen.findAllByRole('button', { name: 'Save profile — Work account (GitHub)' })).length,
    ).toBeGreaterThanOrEqual(1);

    expect(
      screen.getByText('GitHub: browser session pending — finish signing in, close the browser window, then save the profile.'),
    ).toBeInTheDocument();
    const saveButtons = screen.getAllByRole('button', { name: 'Save profile — Work account (GitHub)' });
    await user.click(saveButtons[0]);
    await waitFor(() => expect(api.saveAuthenticatedProfile).toHaveBeenCalledWith('acc-1'));
    expect(await screen.findByText('Profile saved and encrypted for GitHub.')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Mark unavailable — Work account (GitLab)' }),
    );
    await waitFor(() => expect(api.markSessionUnavailable).toHaveBeenCalledWith('acc-2'));
    expect(
      await screen.findByText('Marked GitLab as unavailable. Re-authenticate to refresh the profile.'),
    ).toBeInTheDocument();
  });
});
