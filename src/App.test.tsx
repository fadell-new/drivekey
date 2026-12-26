import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from './test/utils';
import { makeDetail, makeStatus, makeVault } from './test/fixtures';
import { api } from './lib/api';
import App from './App';

vi.mock('./lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lib/api')>();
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
  window.localStorage.setItem('usbkey.lang', 'en');
  window.localStorage.setItem('usbkey.theme', 'dark');
  document.documentElement.dataset.theme = 'dark';
  vi.mocked(api.appStatus).mockResolvedValue(makeStatus());
  vi.mocked(api.listWebsites).mockResolvedValue([makeDetail()]);
  vi.mocked(api.emergencyLock).mockResolvedValue({ ...makeVault(), unlocked: false, emergencyLocked: true });
});

describe('App shell', () => {
  it('does not claim USB is connected before status loads, then shows real state', async () => {
    let resolveStatus: (value: ReturnType<typeof makeStatus>) => void = () => undefined;
    vi.mocked(api.appStatus).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveStatus = resolve;
        }),
    );
    renderWithProviders(<App />);

    // While pending: loading label, never a green "Connected".
    expect((await screen.findAllByText('Loading…')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();

    resolveStatus(makeStatus());
    expect((await screen.findAllByText('Connected')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  });

  it('navigates between pages and switches language', async () => {
    const user = userEvent.setup();
    renderWithProviders(<App />);
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Website registry 1' }));
    expect(await screen.findByRole('heading', { name: 'Website Registry' })).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Add website',
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Add a website' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(await screen.findByRole('heading', { name: 'เพิ่มเว็บไซต์' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('th');
  });

  it('requires confirmation before engaging the emergency lock', async () => {
    vi.mocked(api.appStatus)
      .mockResolvedValueOnce(makeStatus())
      .mockResolvedValue(makeStatus({ vault: { unlocked: false, emergencyLocked: true } }));
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await screen.findByRole('heading', { name: 'Overview' });

    await user.click(screen.getByRole('button', { name: 'Emergency lock' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Engage emergency lock?' })).toBeInTheDocument();
    expect(api.emergencyLock).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Engage emergency lock' }));
    await waitFor(() => expect(api.emergencyLock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect((await screen.findAllByText('Emergency locked')).length).toBeGreaterThan(0);
  });

  it('toggles the theme and exposes a skip-to-content link', async () => {
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await screen.findByRole('heading', { name: 'Overview' });
    expect(document.documentElement.dataset.theme).toBe('dark');
    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main-scroll');
  });
});
