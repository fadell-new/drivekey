import type { I18nKey } from '../i18n';
import { en } from '../i18n';
import type { AppError, ValidationIssue } from './types';

export type TranslateFn = (key: I18nKey, vars?: Record<string, string | number>) => string;

const KNOWN_ERROR_CODES: Set<string> = new Set(
  (Object.keys(en) as I18nKey[])
    .filter((key) => key.startsWith('errors.'))
    .map((key) => key.slice('errors.'.length)),
);

export function isKnownErrorCode(code: string): boolean {
  return KNOWN_ERROR_CODES.has(code);
}

export function errorKey(code: string): I18nKey {
  return (KNOWN_ERROR_CODES.has(code) ? `errors.${code}` : 'errors.unknown') as I18nKey;
}

/** Localize a typed backend error by code, falling back to its (non-secret) message. */
export function errorText(t: TranslateFn, error: AppError | unknown): string {
  const err = error as Partial<AppError> | null | undefined;
  if (err && typeof err.code === 'string' && KNOWN_ERROR_CODES.has(err.code)) {
    return t(errorKey(err.code));
  }
  if (err && typeof err.message === 'string' && err.message.length > 0) {
    return err.message;
  }
  return t('errors.unknown');
}

/** Localize a validation issue by its code. */
export function issueText(t: TranslateFn, issue: ValidationIssue): string {
  if (KNOWN_ERROR_CODES.has(issue.code)) {
    return t(errorKey(issue.code));
  }
  return issue.message;
}

/** Resolve a short error/issue code to localized text, falling back to a non-secret message. */
export function codeText(t: TranslateFn, code: string, fallback?: string): string {
  if (KNOWN_ERROR_CODES.has(code)) return t(errorKey(code));
  return fallback || t('errors.unknown');
}

export function extractIssues(error: AppError | null | undefined): ValidationIssue[] {
  const raw = error?.details?.issues;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is ValidationIssue =>
      !!item &&
      typeof item === 'object' &&
      typeof (item as ValidationIssue).field === 'string' &&
      typeof (item as ValidationIssue).code === 'string' &&
      typeof (item as ValidationIssue).message === 'string',
  );
}
