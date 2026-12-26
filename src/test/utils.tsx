import type { ReactElement } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { I18nProvider } from '../i18n';
import { AppProvider } from '../state/AppContext';

/** Render a page inside the real i18n + app-state providers (API calls mocked per test file). */
export function renderWithProviders(ui: ReactElement): RenderResult {
  try {
    window.localStorage.setItem('usbkey.lang', 'en');
  } catch {
    // jsdom storage should exist
  }
  return render(
    <I18nProvider>
      <AppProvider>{ui}</AppProvider>
    </I18nProvider>,
  );
}
