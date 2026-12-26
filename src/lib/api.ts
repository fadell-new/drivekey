import { invoke } from '@tauri-apps/api/core';
import type {
  AccountCreateInput,
  AccountFieldsInput,
  AccountView,
  AppError,
  AppStatus,
  AuthSession,
  BrowserInfo,
  ClearWorkspacesResult,
  CopyCredentialInput,
  CopyCredentialResult,
  CreateAccountInput,
  CreateWebsiteInput,
  DeleteResult,
  LaunchResult,
  SessionStatus,
  UpdateAccountInput,
  UpdateWebsiteInput,
  UrlInspection,
  UsbStatus,
  ValidationReport,
  VaultStatus,
  WebsiteDetail,
  WebsiteDraft,
  WebsiteSettings,
} from './types';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Convert any thrown value into the typed backend error shape without leaking internals. */
export function normalizeAppError(error: unknown): AppError {
  if (error && typeof error === 'object') {
    const candidate = error as Partial<AppError>;
    if (typeof candidate.code === 'string' && typeof candidate.message === 'string') {
      return {
        code: candidate.code,
        message: candidate.message,
        field: typeof candidate.field === 'string' ? candidate.field : undefined,
        details:
          candidate.details && typeof candidate.details === 'object'
            ? (candidate.details as Record<string, unknown>)
            : undefined,
      };
    }
  }
  if (typeof error === 'string' && error.length > 0) {
    return { code: 'unknown', message: error };
  }
  return {
    code: 'unknown',
    message: 'The operation could not be completed.',
  };
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw normalizeAppError(error);
  }
}

export const api = {
  inspectWebsiteUrl: (url: string, allowHttp = false) =>
    call<UrlInspection>('inspect_website_url', { input: { url, allowHttp } }),

  validateWebsite: (draft: WebsiteDraft) =>
    call<ValidationReport>('validate_website', { input: draft }),

  createWebsite: (input: CreateWebsiteInput) =>
    call<WebsiteDetail>('create_website', { input }),

  updateWebsite: (input: UpdateWebsiteInput) =>
    call<WebsiteDetail>('update_website', { input }),

  deleteWebsite: (websiteId: string) =>
    call<DeleteResult>('delete_website', { input: { websiteId } }),

  getWebsite: (websiteId: string) =>
    call<WebsiteDetail>('get_website', { input: { websiteId } }),

  listWebsites: () => call<WebsiteDetail[]>('list_websites'),

  createAccount: (input: CreateAccountInput) =>
    call<AccountView>('create_account', { input }),

  updateAccount: (input: UpdateAccountInput) =>
    call<AccountView>('update_account', { input }),

  removeAccount: (accountId: string) =>
    call<DeleteResult>('remove_account', { input: { accountId } }),

  getSessionStatus: (accountId: string) =>
    call<SessionStatus>('get_session_status', { input: { accountId } }),

  markSessionUnavailable: (accountId: string) =>
    call<SessionStatus>('mark_session_unavailable', { input: { accountId } }),

  launchWebsite: (accountId: string) =>
    call<LaunchResult>('launch_website', { input: { accountId } }),

  beginWebsiteAuthentication: (accountId: string) =>
    call<AuthSession>('begin_website_authentication', { input: { accountId } }),

  saveAuthenticatedProfile: (accountId: string) =>
    call<SessionStatus>('save_authenticated_profile', { input: { accountId } }),

  vaultStatus: () => call<VaultStatus>('vault_status'),

  vaultInitialize: (password: string) =>
    call<VaultStatus>('vault_initialize', { input: { password } }),

  vaultUnlock: (password: string) =>
    call<VaultStatus>('vault_unlock', { input: { password } }),

  vaultLock: () => call<VaultStatus>('vault_lock'),

  emergencyLock: () => call<VaultStatus>('emergency_lock'),

  usbStatus: () => call<UsbStatus>('usb_status'),

  browserInfo: () => call<BrowserInfo>('browser_info'),

  appStatus: () => call<AppStatus>('app_status'),

  copyCredentialToClipboard: (input: CopyCredentialInput) =>
    call<CopyCredentialResult>('copy_credential_to_clipboard', { input }),

  clearTemporaryWorkspaces: () =>
    call<ClearWorkspacesResult>('clear_temporary_workspaces'),
};

export type { WebsiteSettings, AccountFieldsInput, AccountCreateInput };
