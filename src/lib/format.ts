import type { TranslateFn } from './errors';

export function formatDateTime(ms: number | null | undefined, lang: 'en' | 'th'): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function shortId(id: string | null | undefined): string {
  if (!id) return '';
  return id.length > 8 ? id.slice(0, 8) : id;
}

export function accountCountLabel(t: TranslateFn, count: number): string {
  return t(count === 1 ? 'registry.accountCountOne' : 'registry.accountCountOther', { count });
}

/** 0 = empty, 1 = weak, 2 = fair, 3 = good, 4 = strong — a display hint, never a gate. */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0;
  let score = 0;
  const len = password.length;
  if (len >= 8) score += 1;
  if (len >= 12) score += 1;
  if (len >= 16) score += 1;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (classes >= 2) score += 1;
  if (classes >= 3) score += 1;
  if (classes >= 4) score += 1;
  if (score <= 2) return 1;
  if (score === 3) return 2;
  if (score <= 5) return 3;
  return 4;
}
