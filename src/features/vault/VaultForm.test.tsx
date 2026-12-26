import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '../../i18n';
import { api } from '../../lib/api';
import { makeVault } from '../../test/fixtures';
import { VaultForm } from './VaultForm';

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      vaultInitialize: vi.fn(),
      vaultUnlock: vi.fn(),
    },
  };
});

function renderForm(mode: 'setup' | 'unlock', onSuccess = vi.fn()) {
  window.localStorage.setItem('usbkey.lang', 'en');
  render(
    <I18nProvider>
      <VaultForm mode={mode} onSuccess={onSuccess} />
    </I18nProvider>,
  );
  return { onSuccess, user: userEvent.setup() };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('VaultForm', () => {
  it('setup: enforces minimum length and confirmation before calling the backend', async () => {
    const { user, onSuccess } = renderForm('setup');
    const password = screen.getByLabelText('Create master password');
    await user.type(password, 'short');
    await user.click(screen.getByRole('button', { name: 'Create Vault' }));
    expect(await screen.findByText('Use at least 10 characters.')).toBeInTheDocument();
    expect(api.vaultInitialize).not.toHaveBeenCalled();

    await user.clear(password);
    await user.type(password, 'correct horse battery');
    await user.type(screen.getByLabelText('Confirm master password'), 'different password');
    await user.click(screen.getByRole('button', { name: 'Create Vault' }));
    expect(await screen.findByText('The passwords do not match.')).toBeInTheDocument();
    expect(api.vaultInitialize).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('setup: creates the Vault and calls onSuccess with the entered password only', async () => {
    vi.mocked(api.vaultInitialize).mockResolvedValue(makeVault());
    const { user, onSuccess } = renderForm('setup');
    await user.type(screen.getByLabelText('Create master password'), 'Correct-Horse-Battery-99!');
    await user.type(screen.getByLabelText('Confirm master password'), 'Correct-Horse-Battery-99!');
    expect(screen.getByText('Strong')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create Vault' }));

    await waitFor(() =>
      expect(api.vaultInitialize).toHaveBeenCalledWith('Correct-Horse-Battery-99!'),
    );
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(document.body.textContent).not.toContain('Correct-Horse-Battery-99!');
  });

  it('unlock: shows a localized backend error and keeps the form usable', async () => {
    vi.mocked(api.vaultUnlock).mockRejectedValue({
      code: 'invalid_master_password',
      message: 'That master password is not correct.',
    });
    const { user, onSuccess } = renderForm('unlock');
    await user.type(screen.getByLabelText('Master password'), 'wrong password');
    await user.click(screen.getByRole('button', { name: 'Unlock Vault' }));

    expect(await screen.findByText('That master password is not correct.')).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Unlock Vault' })).toBeEnabled();
  });

  it('unlock: succeeds and toggles password visibility', async () => {
    vi.mocked(api.vaultUnlock).mockResolvedValue(makeVault());
    const { user, onSuccess } = renderForm('unlock');
    const input = screen.getByLabelText('Master password');
    expect(input).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    await user.type(input, 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Unlock Vault' }));

    await waitFor(() => expect(api.vaultUnlock).toHaveBeenCalledWith('correct horse battery'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  });
});
