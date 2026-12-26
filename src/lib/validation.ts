// Frontend UX validation helpers. These mirror the backend rules for immediate feedback only;
// the Rust backend remains authoritative for every create/update command.

import type { NormalizedWebsite, WebsiteDraft } from './types';

export interface ParsedUrl {
  url: string;
  origin: string;
  domain: string;
  unicodeDomain: string;
  scheme: 'http' | 'https';
}

export interface UrlParseResult {
  ok: boolean;
  code?: string;
  parsed?: ParsedUrl;
}

const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*$/;
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;
const LOCAL_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa', '.lan'];

export function collapseWhitespace(input: string): string {
  return input.trim().split(/\s+/).filter(Boolean).join(' ');
}

function validPublicDomain(hostname: string): string | null {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return 'invalid_domain';
  if (host.length > 253) return 'invalid_domain';
  if (host === 'localhost' || LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return 'local_host_not_allowed';
  }
  const labels = host.split('.');
  if (labels.length < 2) return 'local_host_not_allowed';
  for (const label of labels) {
    if (label.length === 0 || label.length > 63) return 'invalid_domain';
    if (label.startsWith('-') || label.endsWith('-')) return 'invalid_domain';
    if (!/^[a-z0-9-]+$/.test(label)) return 'invalid_domain';
  }
  const tld = labels[labels.length - 1];
  const validTld = /^xn--[a-z0-9-]{2,}$/.test(tld) || /^[a-z]{2,}$/.test(tld);
  if (!validTld) return 'invalid_domain';
  return null;
}

/** Detect obvious mixed Latin + Cyrillic/Greek/Cherokee input before punycode conversion. */
function looksLikeHomograph(rawHost: string): boolean {
  const hasLatin = /[A-Za-z]/.test(rawHost);
  const hasConfusable = /[\u0370-\u03FF\u0400-\u052F\u13A0-\u13FF\uAB70-\uABBF]/.test(rawHost);
  return hasLatin && hasConfusable;
}

/** Control characters / bidi overrides that enable visual spoofing in names and labels. */
export function hasUnsafeTextChars(input: string): boolean {
  return [...input].some((ch) => {
    const code = ch.charCodeAt(0);
    return (
      code < 0x20 ||
      code === 0x7f ||
      code === 0x061c ||
      code === 0x200e ||
      code === 0x200f ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    );
  });
}

export function parseWebsiteUrl(raw: string, allowHttp: boolean): UrlParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, code: 'url_required' };
  if (/[\s\\]/.test(trimmed)) return { ok: false, code: 'invalid_url' };
  if ([...trimmed].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) {
    return { ok: false, code: 'invalid_url' };
  }
  if (trimmed.startsWith('//')) return { ok: false, code: 'invalid_url' };

  let candidate = trimmed;
  const colon = trimmed.indexOf(':');
  if (colon >= 0) {
    const head = trimmed.slice(0, colon);
    const rest = trimmed.slice(colon);
    if (SCHEME_RE.test(head) && !head.includes('.')) {
      const lower = head.toLowerCase();
      if (lower === 'http' || lower === 'https') {
        if (!rest.startsWith('://')) return { ok: false, code: 'invalid_url' };
      } else {
        return { ok: false, code: 'unsupported_scheme' };
      }
    } else if (rest.startsWith('://')) {
      return { ok: false, code: 'invalid_url' };
    } else {
      candidate = `https://${trimmed}`;
    }
  } else {
    candidate = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, code: 'invalid_url' };
  }
  const scheme = parsed.protocol.replace(':', '').toLowerCase();
  if (scheme !== 'http' && scheme !== 'https') return { ok: false, code: 'unsupported_scheme' };
  if (parsed.username || parsed.password) return { ok: false, code: 'credentials_in_url' };

  const rawHost = parsed.hostname;
  if (!rawHost) return { ok: false, code: 'missing_host' };
  if (rawHost.startsWith('[') || rawHost.includes(':') || IPV4_RE.test(rawHost)) {
    return { ok: false, code: 'ip_address_not_allowed' };
  }
  // Capture the Unicode host before the URL parser's punycode is the only representation left.
  const rawAuthority = trimmed.replace(/^[a-zA-Z]+:\/\//, '').split(/[/?#]/)[0].split('@').pop() ?? '';
  const rawHostPort = rawAuthority.startsWith('[') ? rawAuthority : rawAuthority.replace(/:\d+$/, '');
  if (looksLikeHomograph(rawHostPort)) return { ok: false, code: 'homograph_suspected' };

  const hostname = rawHost.toLowerCase().replace(/\.$/, '');
  const domainError = validPublicDomain(hostname);
  if (domainError) return { ok: false, code: domainError };
  if (scheme === 'http' && !allowHttp) return { ok: false, code: 'https_required' };

  if (parsed.origin === 'null') return { ok: false, code: 'invalid_url' };
  parsed.hash = '';
  const origin = parsed.origin;
  // Keep a human-readable Unicode host when the user typed one (the URL parser punycodes it).
  // A punycode input cannot be decoded with web APIs alone, so it shows the ASCII form only.
  const rawHostTrimmed = rawHostPort.replace(/\.$/, '').toLowerCase();
  const hasNonAsciiHost = [...rawHostTrimmed].some((ch) => ch.charCodeAt(0) > 0x7f);
  const unicodeDomain = rawHostTrimmed.length > 0 && hasNonAsciiHost ? rawHostTrimmed : hostname;
  return {
    ok: true,
    parsed: {
      url: parsed.href,
      origin,
      domain: hostname,
      unicodeDomain,
      scheme,
    },
  };
}

/** Validate a bare hostname (domain field / allowlist entry without wildcard). */
export function validateHostnameCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'invalid_domain';
  if (/[\s/\\:@?#%[\]]/.test(trimmed)) return 'invalid_domain';
  if (looksLikeHomograph(trimmed)) return 'homograph_suspected';
  let ascii: string;
  try {
    // URL parsing performs UTS-46 IDN → punycode conversion consistently with the backend.
    ascii = new URL(`https://${trimmed}`).hostname.toLowerCase();
  } catch {
    return 'invalid_domain';
  }
  if (ascii.startsWith('[') || ascii.includes(':') || IPV4_RE.test(ascii)) {
    return 'ip_address_not_allowed';
  }
  return validPublicDomain(ascii);
}

/** Validate an allowlist entry: exact hostname or `*.hostname`. */
export function validateAllowlistEntry(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'invalid_domain';
  if (trimmed.startsWith('*.')) {
    const rest = trimmed.slice(2);
    if (rest.includes('*')) return 'invalid_domain';
    return validateHostnameCode(rest);
  }
  if (trimmed.includes('*')) return 'invalid_domain';
  return validateHostnameCode(trimmed);
}

export function normalizeAllowlistEntry(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const wildcard = trimmed.startsWith('*.');
  const host = wildcard ? trimmed.slice(2) : trimmed;
  try {
    const ascii = new URL(`https://${host}`).hostname.toLowerCase();
    return wildcard ? `*.${ascii}` : ascii;
  } catch {
    return trimmed;
  }
}

/** Rewrite an existing URL's hostname (used when the Domain field is edited manually). */
export function replaceUrlHost(rawUrl: string, newHost: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || !newHost.trim()) return null;
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (!/^https?:$/.test(url.protocol)) return null;
    url.hostname = newHost.trim();
    return url.href;
  } catch {
    return null;
  }
}

export function validateNameCode(name: string): string | null {
  const collapsed = collapseWhitespace(name);
  const len = [...collapsed].length;
  if (len === 0) return 'name_required';
  if (len < 2 || len > 80) return 'name_length';
  if (hasUnsafeTextChars(collapsed)) return 'name_invalid';
  return null;
}

export function validateDescriptionCode(description: string): string | null {
  const trimmed = collapseWhitespace(description);
  if (!trimmed) return null;
  if ([...trimmed].length > 280) return 'description_too_long';
  if (hasUnsafeTextChars(trimmed)) return 'description_invalid';
  return null;
}

/**
 * Validate an optional icon URL. When `siteDomain` is provided the icon must be hosted on that
 * domain or a subdomain so previews never load third-party tracking pixels.
 */
export function validateIconUrlCode(iconUrl: string, siteDomain?: string): string | null {
  const trimmed = iconUrl.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2048) return 'icon_url_too_long';
  const res = parseWebsiteUrl(trimmed, false);
  if (!res.ok || !res.parsed) return res.code ?? 'invalid_url';
  if (siteDomain) {
    const host = res.parsed.domain;
    const base = siteDomain.toLowerCase();
    if (host !== base && !host.endsWith(`.${base}`)) return 'icon_domain_mismatch';
  }
  return null;
}

export function validateAccountNameCode(name: string): string | null {
  const collapsed = collapseWhitespace(name);
  const len = [...collapsed].length;
  if (len === 0) return 'account_name_required';
  if (len < 2 || len > 60) return 'account_name_length';
  if (hasUnsafeTextChars(collapsed)) return 'account_name_invalid';
  return null;
}

export function validateUsernameCode(username: string): string | null {
  const trimmed = username.trim();
  if (!trimmed) return 'username_required';
  if ([...trimmed].length > 254) return 'username_too_long';
  if (hasUnsafeTextChars(trimmed)) return 'username_invalid';
  return null;
}

export function validateAccountDescriptionCode(description: string): string | null {
  const trimmed = collapseWhitespace(description);
  if (!trimmed) return null;
  if ([...trimmed].length > 160) return 'account_description_too_long';
  if (hasUnsafeTextChars(trimmed)) return 'account_description_invalid';
  return null;
}

export interface LocalDraftErrors {
  name?: string;
  url?: string;
  description?: string;
  iconUrl?: string;
  domainAllowlist?: string;
  accountName?: string;
  username?: string;
  accountDescription?: string;
  password?: string;
}

export interface LocalValidateOptions {
  mode: 'create' | 'edit';
  authenticationType: import('./types').AuthenticationType;
  password: string;
  credentialStored: boolean;
  accountName: string;
  username: string;
  accountDescription: string;
}

/** Validate create/edit form values locally (UX only). Returns a map of field → error code. */
export function validateAddWebsiteLocal(
  draft: WebsiteDraft,
  opts: LocalValidateOptions,
): LocalDraftErrors {
  const errors: LocalDraftErrors = {};
  const nameCode = validateNameCode(draft.name);
  if (nameCode) errors.name = nameCode;
  const urlRes = parseWebsiteUrl(draft.url, !draft.enforceHttps);
  if (!urlRes.ok) errors.url = urlRes.code ?? 'invalid_url';
  const descCode = validateDescriptionCode(draft.description ?? '');
  if (descCode) errors.description = descCode;
  const iconCode = validateIconUrlCode(draft.iconUrl ?? '', urlRes.parsed?.domain);
  if (iconCode) errors.iconUrl = iconCode;
  if (draft.domainAllowlist.length > 50) errors.domainAllowlist = 'allowlist_too_long';
  else {
    for (const entry of draft.domainAllowlist) {
      if (entry.trim() && validateAllowlistEntry(entry)) {
        errors.domainAllowlist = 'invalid_allowlist_entry';
        break;
      }
    }
  }
  const accName = validateAccountNameCode(opts.accountName);
  if (accName) errors.accountName = accName;
  const uname = validateUsernameCode(opts.username);
  if (uname) errors.username = uname;
  const accDesc = validateAccountDescriptionCode(opts.accountDescription);
  if (accDesc) errors.accountDescription = accDesc;

  if (opts.authenticationType === 'credential_manager') {
    if (opts.mode === 'create' || !opts.credentialStored) {
      if (!opts.password) errors.password = 'credential_required';
      else if ([...opts.password].length > 512) errors.password = 'credential_too_long';
    } else if (opts.password && [...opts.password].length > 512) {
      errors.password = 'credential_too_long';
    }
  }
  return errors;
}

/** Build the payload value for ValidationReport-normalized draft preview (unused by backend). */
export function normalizedFromParsed(
  parsed: ParsedUrl,
  draft: WebsiteDraft,
): Partial<NormalizedWebsite> {
  return {
    origin: parsed.origin,
    url: parsed.url,
    domain: parsed.domain,
    enforceHttps: draft.enforceHttps,
  };
}
