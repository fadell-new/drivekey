import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../lib/api';
import { renderWithProviders } from '../../test/utils';
import { UnlockDialog } from '../vault/UnlockDialog';
import { makeDetail, makeStatus, makeVault } from '../../test/fixtures';
import { RegistryPage } from './RegistryPage';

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

describe('RegistryPage', () => {
  it('shows the empty state and navigates to Add Website', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    renderWithProviders(<RegistryPage onNavigate={onNavigate} />);

    expect(await screen.findByText('No websites registered yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add a website' }));
    expect(onNavigate).toHaveBeenCalledWith({ name: 'add' });
  });

  it('renders registered websites, launches an account and toasts the result', async () => {
    vi.mocked(api.listWebsites).mockResolvedValue([makeDetail({ website: { name: 'GitHub' } })]);
    vi.mocked(api.launchWebsite).mockResolvedValue({
      launched: true,
      accountId: 'acc-1',
      mode: 'savedProfile',
      browserName: 'Microsoft Edge',
    });
    const user = userEvent.setup();
    renderWithProviders(<RegistryPage onNavigate={vi.fn()} />);

    expect(await screen.findByRole('heading', { name: 'GitHub' })).toBeInTheDocument();
    expect(screen.getByText('1 of 1 websites')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Launch — GitHub' }));

    await waitFor(() => expect(api.launchWebsite).toHaveBeenCalledWith('acc-1'));
    expect(await screen.findByText('Opened GitHub in the dedicated browser.')).toBeInTheDocument();
    expect(api.listWebsites).toHaveBeenCalledTimes(2);
  });

  it('opens the Vault unlock dialog when launch reports vault_locked', async () => {
    vi.mocked(api.listWebsites).mockResolvedValue([makeDetail()]);
    vi.mocked(api.launchWebsite).mockRejectedValue({
      code: 'vault_locked',
      message: 'The Vault is locked.',
    });
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <RegistryPage onNavigate={vi.fn()} />
        <UnlockDialog />
      </>,
    );
    await screen.findByRole('heading', { name: 'GitHub' });
    await user.click(screen.getByRole('button', { name: 'Launch — GitHub' }));

    expect(
      await screen.findByText('The Vault is locked. Unlock it with your master password to continue.'),
    ).toBeInTheDocument();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Unlock the Vault' })).toBeInTheDocument();
  });

  it('confirms deletion in a dialog before calling deleteWebsite', async () => {
    vi.mocked(api.listWebsites)
      .mockResolvedValueOnce([makeDetail()])
      .mockResolvedValue([]);
    vi.mocked(api.deleteWebsite).mockResolvedValue({ deleted: true, id: 'site-1' });
    const user = userEvent.setup();
    renderWithProviders(<RegistryPage onNavigate={vi.fn()} />);

    await screen.findByRole('heading', { name: 'GitHub' });
    await user.click(screen.getByRole('button', { name: 'Delete — GitHub' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Delete GitHub?' })).toBeInTheDocument();
    expect(api.deleteWebsite).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Delete website' }));
    await waitFor(() => expect(api.deleteWebsite).toHaveBeenCalledWith('site-1'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Deleted GitHub.')).toBeInTheDocument();
  });

  it('filters by search text and shows the no-results state', async () => {
    vi.mocked(api.listWebsites).mockResolvedValue([makeDetail()]);
    const user = userEvent.setup();
    renderWithProviders(<RegistryPage onNavigate={vi.fn()} />);
    await screen.findByRole('heading', { name: 'GitHub' });

    await user.type(screen.getByLabelText('Search websites'), 'nothing-matches');
    expect(await screen.findByText('No websites match your search.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'GitHub' })).not.toBeInTheDocument();
  });

  it('offers Save profile while a browser session is pending', async () => {
    const pending = makeDetail({
      account: { hasSavedProfile: false },
      session: { availability: 'pending', hasSavedProfile: false },
    });
    vi.mocked(api.listWebsites).mockResolvedValue([pending]);
    vi.mocked(api.saveAuthenticatedProfile).mockResolvedValue({
      ...pending.sessions[0],
      availability: 'available',
      hasSavedProfile: true,
      profileId: 'profile-12345678',
    });
    const user = userEvent.setup();
    renderWithProviders(<RegistryPage onNavigate={vi.fn()} />);
    await screen.findByRole('heading', { name: 'GitHub' });

    await user.click(screen.getByRole('button', { name: 'Save profile — GitHub' }));
    await waitFor(() => expect(api.saveAuthenticatedProfile).toHaveBeenCalledWith('acc-1'));
    expect(await screen.findByText('Encrypted profile saved for GitHub.')).toBeInTheDocument();
  });

  it('prompts for unlock when the vault is locked', async () => {
    vi.mocked(api.appStatus).mockResolvedValue(makeStatus({ vault: { ...makeVault(), unlocked: false } }));
    vi.mocked(api.listWebsites).mockResolvedValue([makeDetail()]);
    const user = userEvent.setup();
    renderWithProviders(<RegistryPage onNavigate={vi.fn()} />);
    expect(
      await screen.findByText('Unlock the Vault to use a saved profile or hand off credentials.'),
    ).toBeInTheDocument();
    expect(api.listWebsites).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Launch — GitHub' }));
    expect(api.launchWebsite).toHaveBeenCalledWith('acc-1');
  });
});
