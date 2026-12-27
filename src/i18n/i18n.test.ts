import { describe, expect, it } from 'vitest';
import { en, th, translate, type I18nKey } from './index';

describe('i18n catalogs', () => {
  it('has identical, non-empty EN and TH key sets', () => {
    const enKeys = Object.keys(en).sort();
    const thKeys = Object.keys(th).sort();
    expect(thKeys).toEqual(enKeys);
    for (const key of enKeys as I18nKey[]) {
      expect(en[key].trim().length, `empty EN ${key}`).toBeGreaterThan(0);
      expect(th[key].trim().length, `empty TH ${key}`).toBeGreaterThan(0);
    }
  });

  it('interpolates named variables and leaves unknown placeholders intact', () => {
    expect(translate('en', 'registry.accountCountOne', { count: 1 })).toBe('1 account');
    expect(translate('en', 'add.status.issues', { count: 3 })).toBe('3 field issue(s)');
    expect(translate('en', 'add.status.issues', {})).toBe('{count} field issue(s)');
    expect(translate('th', 'add.status.issues', { count: 2 })).toContain('2');
  });

  it('provides localized error text for every known error code', () => {
    const codes = [
      'https_required',
      'unsupported_scheme',
      'homograph_suspected',
      'duplicate_website',
      'vault_locked',
      'invalid_master_password',
      'usb_disconnected',
      'browser_unavailable',
      'authentication_required',
      'recovery_required',
      'duplicate_account',
      'credential_required',
      'origin_mismatch',
    ];
    for (const code of codes) {
      const key = `errors.${code}` as I18nKey;
      expect(en[key], `missing EN ${key}`).toBeDefined();
      expect(th[key], `missing TH ${key}`).toBeDefined();
    }
  });

  it('keeps Thai localization in Thai script for core labels', () => {
    const thaiKeys: I18nKey[] = ['add.title', 'nav.registry', 'vault.unlock', 'sessions.title', 'security.title'];
    for (const key of thaiKeys) {
      expect(/[\u0E00-\u0E7F]/.test(th[key]), `expected Thai script for ${key}`).toBe(true);
    }
  });

  it('describes the Firefox Portable-first dedicated browser honestly', () => {
    for (const catalog of [en, th]) {
      expect(catalog['add.auth.browser_session.panelBody']).toContain('Firefox Portable');
      expect(catalog['add.auth.browser_session.point3']).toMatch(/provider|ผู้ให้บริการ/);
      expect(catalog['errors.browser_unavailable']).toContain('Firefox Portable');
      expect(catalog['errors.recovery_required']).toMatch(/different browser|เบราว์เซอร์อื่น|ต่างเบราว์เซอร์/);
      expect(catalog['dashboard.attention.browser']).toContain('Firefox Portable');
      expect(catalog['security.browser.missing']).toContain('Firefox Portable');
    }
  });
});
