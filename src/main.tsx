import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { I18nProvider } from './i18n';
import { AppProvider } from './state/AppContext';
import './styles.css';

async function bootstrap() {
  // Dev-only visual harness: enables reviewing screens in a plain browser without the Rust
  // backend. Excluded from production builds via import.meta.env.DEV.
  if (import.meta.env.DEV && !('__TAURI_INTERNALS__' in window)) {
    const { installPreviewBridge } = await import('./dev/previewBridge');
    installPreviewBridge();
  }

  const container = document.getElementById('root');
  if (!container) throw new Error('Root element missing');
  createRoot(container).render(
    <StrictMode>
      <I18nProvider>
        <AppProvider>
          <App />
        </AppProvider>
      </I18nProvider>
    </StrictMode>,
  );
}

void bootstrap();
