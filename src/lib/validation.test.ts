import { describe, expect, it } from 'vitest';
import {
  collapseWhitespace,
  normalizeAllowlistEntry,
  parseWebsiteUrl,
  replaceUrlHost,
  validateAccountDescriptionCode,
  validateAccountNameCode,
  validateAddWebsiteLocal,
  validateAllowlistEntry,
  validateDescriptionCode,
  validateHostnameCode,
  validateIconUrlCode,
  validateNameCode,
  validateUsernameCode,
} from './validation';
import type { WebsiteDraft } from './types';

function draft(overrides: Partial<WebsiteDraft> = {}): WebsiteDraft {
  return {
    name: 'GitHub',
    url: 'github.com',
    category: 'developer',
    description: '',
    iconUrl: '',
    enforceHttps: true,
    domainAllowlist: [],
    ...overrides,
  };
}

describe('parseWebsiteUrl', () => {
  it('assumes HTTPS and normalizes a bare domain', () => {
    const result = parseWebsiteUrl('GitHub.com/Login', true);
    expect(result.ok).toBe(true);
    expect(result.parsed).toMatchObject({
      url: 'https://github.com/Login',
      origin: 'https://github.com',
      domain: 'github.com',
      scheme: 'https',
    });
  });

  it('strips fragments and preserves query', () => {
    const result = parseWebsiteUrl('https://example.com/path?x=1#frag', false);
    expect(result.parsed?.url).toBe('https://example.com/path?x=1');
  });

  it('requires HTTPS by default and allows HTTP only when explicitly enabled', () => {
    expect(parseWebsiteUrl('http://example.com', false)).toMatchObject({ ok: false, code: 'https_required' });
    expect(parseWebsiteUrl('http://example.com/login', true)).toMatchObject({
      ok: true,
      parsed: { origin: 'http://example.com', scheme: 'http' },
    });
  });

  it('rejects javascript, data, file and other schemes', () => {
    for (const raw of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///C:/Windows/win.ini',
      'ftp://example.com/file',
      'mailto:user@example.com',
      'custom-scheme://example.com',
    ]) {
      expect(parseWebsiteUrl(raw, true)).toMatchObject({ ok: false, code: 'unsupported_scheme' });
    }
  });

  it('rejects URL credentials, IP literals and local hosts', () => {
    expect(parseWebsiteUrl('https://user:pass@example.com', false).code).toBe('credentials_in_url');
    expect(parseWebsiteUrl('https://example.com@evil.test', false).code).toBe('credentials_in_url');
    expect(parseWebsiteUrl('https://127.0.0.1', false).code).toBe('ip_address_not_allowed');
    expect(parseWebsiteUrl('https://[::1]/', false).code).toBe('ip_address_not_allowed');
    expect(parseWebsiteUrl('localhost', false).code).toBe('local_host_not_allowed');
    expect(parseWebsiteUrl('https://intranet', false).code).toBe('local_host_not_allowed');
    expect(parseWebsiteUrl('https://printer.local/', false).code).toBe('local_host_not_allowed');
  });

  it('rejects malformed input and whitespace/backslash tricks', () => {
    expect(parseWebsiteUrl('   ', false)).toMatchObject({ ok: false, code: 'url_required' });
    expect(parseWebsiteUrl('//example.com', false).code).toBe('invalid_url');
    expect(parseWebsiteUrl('https://example.com\\@evil.test', false).code).toBe('invalid_url');
    expect(parseWebsiteUrl('https://exa mple.com', false).code).toBe('invalid_url');
    expect(parseWebsiteUrl('https://example..com', false).code).toBe('invalid_domain');
    expect(parseWebsiteUrl('https://example.c', false).code).toBe('invalid_domain');
    expect(['invalid_url', 'invalid_domain']).toContain(
      parseWebsiteUrl('https://example.123', false).code,
    );
  });

  it('normalizes IDNs to punycode', () => {
    const result = parseWebsiteUrl('münich.de', false);
    expect(result.ok).toBe(true);
    expect(result.parsed?.domain).toBe('xn--mnich-kva.de');
    expect(result.parsed?.origin).toBe('https://xn--mnich-kva.de');
  });

  it('rejects mixed Latin + Cyrillic/Greek homograph input', () => {
    // Cyrillic "а" + Latin "pple"
    expect(parseWebsiteUrl('https://аpple.com', false)).toMatchObject({ ok: false, code: 'homograph_suspected' });
    expect(parseWebsiteUrl('https://pаypal.com', false).code).toBe('homograph_suspected');
    expect(parseWebsiteUrl('https://gοοgle.com', false).code).toBe('homograph_suspected');
  });

  it('keeps lookalike domains distinct from the registered domain', () => {
    const lookalike = parseWebsiteUrl('https://example.com.evil.test/login', false);
    expect(lookalike.ok).toBe(true);
    expect(lookalike.parsed?.domain).toBe('example.com.evil.test');
    expect(lookalike.parsed?.domain).not.toBe('example.com');
  });
});

describe('hostname and allowlist validation', () => {
  it('accepts public hostnames and wildcard entries', () => {
    expect(validateHostnameCode('example.com')).toBeNull();
    expect(validateHostnameCode('Sub.Example.CO.UK')).toBeNull();
    expect(validateAllowlistEntry('accounts.google.com')).toBeNull();
    expect(validateAllowlistEntry('*.okta.com')).toBeNull();
  });

  it('rejects malformed or unsafe entries', () => {
    for (const bad of ['', 'bad host', 'https://example.com', 'example.com/path', '*', '*.*.example.com', 'a*b.com', 'localhost', '127.0.0.1']) {
      expect(validateAllowlistEntry(bad), bad).not.toBeNull();
    }
    expect(validateHostnameCode('аpple.com')).toBe('homograph_suspected');
  });

  it('normalizes allowlist entries to canonical lowercase punycode', () => {
    expect(normalizeAllowlistEntry(' Accounts.Google.com ')).toBe('accounts.google.com');
    expect(normalizeAllowlistEntry('*.OKTA.com')).toBe('*.okta.com');
    expect(normalizeAllowlistEntry('Münich.de')).toBe('xn--mnich-kva.de');
  });

  it('rewrites only the host while preserving path and scheme', () => {
    expect(replaceUrlHost('github.com/login', 'gitlab.com')).toBe('https://gitlab.com/login');
    expect(replaceUrlHost('http://example.com/a?b=1', 'example.org')).toBe('http://example.org/a?b=1');
    expect(replaceUrlHost('', 'example.org')).toBeNull();
    expect(replaceUrlHost('javascript:alert(1)', 'example.org')).toBeNull();
  });
});

describe('field validators', () => {
  it('validates names and descriptions', () => {
    expect(validateNameCode('')).toBe('name_required');
    expect(validateNameCode('A')).toBe('name_length');
    expect(validateNameCode('  My   Bank ')).toBeNull();
    expect(validateDescriptionCode('x'.repeat(281))).toBe('description_too_long');
    expect(validateDescriptionCode('ok')).toBeNull();
    expect(validateIconUrlCode('http://example.com/favicon.ico')).toBe('https_required');
    expect(validateIconUrlCode('https://example.com/favicon.ico')).toBeNull();
    expect(validateIconUrlCode('')).toBeNull();
    expect(collapseWhitespace('  Work   Account ')).toBe('Work Account');
    expect(validateAccountNameCode('X')).toBe('account_name_length');
    expect(validateUsernameCode('')).toBe('username_required');
    expect(validateUsernameCode('user@example.com')).toBeNull();
    expect(validateAccountDescriptionCode('x'.repeat(161))).toBe('account_description_too_long');
  });
});

describe('validateAddWebsiteLocal', () => {
  const baseOpts = {
    mode: 'create' as const,
    authenticationType: 'browser_session' as const,
    password: '',
    credentialStored: false,
    accountName: 'Work account',
    username: 'fadel@example.com',
    accountDescription: '',
  };

  it('passes a complete browser-session draft', () => {
    expect(validateAddWebsiteLocal(draft(), baseOpts)).toEqual({});
  });

  it('requires a password for credential manager on create', () => {
    const errors = validateAddWebsiteLocal(draft(), {
      ...baseOpts,
      authenticationType: 'credential_manager',
    });
    expect(errors.password).toBe('credential_required');
  });

  it('does not require a new password when editing a stored credential', () => {
    const errors = validateAddWebsiteLocal(draft(), {
      ...baseOpts,
      mode: 'edit',
      authenticationType: 'credential_manager',
      credentialStored: true,
      password: '',
    });
    expect(errors.password).toBeUndefined();
    const tooLong = validateAddWebsiteLocal(draft(), {
      ...baseOpts,
      mode: 'edit',
      authenticationType: 'credential_manager',
      credentialStored: true,
      password: 'x'.repeat(513),
    });
    expect(tooLong.password).toBe('credential_too_long');
  });

  it('reports missing and malformed fields together', () => {
    const errors = validateAddWebsiteLocal(
      draft({ name: '', url: 'javascript:alert(1)', description: 'x'.repeat(281) }),
      { ...baseOpts, accountName: '', username: '' },
    );
    expect(errors).toMatchObject({
      name: 'name_required',
      url: 'unsupported_scheme',
      description: 'description_too_long',
      accountName: 'account_name_required',
      username: 'username_required',
    });
  });

  it('applies HTTPS enforcement based on the draft flag', () => {
    expect(validateAddWebsiteLocal(draft({ url: 'http://example.com' }), baseOpts).url).toBe('https_required');
    expect(
      validateAddWebsiteLocal(draft({ url: 'http://example.com', enforceHttps: false }), baseOpts).url,
    ).toBeUndefined();
  });

  it('validates allowlist entries and limits', () => {
    const errors = validateAddWebsiteLocal(
      draft({ domainAllowlist: ['*.okta.com', 'bad host'] }),
      baseOpts,
    );
    expect(errors.domainAllowlist).toBe('invalid_allowlist_entry');
  });
});
