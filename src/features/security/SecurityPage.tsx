import {
  AppWindow,
  CheckCircle2,
  Info,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react';
import { useI18n, type I18nKey } from '../../i18n';
import { useApp } from '../../state/AppContext';
import { Callout } from '../../components/ui';

interface PostureRow {
  key: I18nKey;
  count: number;
}

export function SecurityPage() {
  const { t } = useI18n();
  const app = useApp();
  const websites = app.websites;
  const total = websites.length;

  const rows: PostureRow[] = [
    {
      key: 'security.posture.https',
      count: websites.filter((w) => w.settings.enforceHttps).length,
    },
    {
      key: 'security.posture.unlock',
      count: websites.filter((w) => w.settings.requireUnlock).length,
    },
    {
      key: 'security.posture.authBefore',
      count: websites.filter((w) => w.settings.requireAuthBeforeAutofill).length,
    },
    {
      key: 'security.posture.autofillDisabled',
      count: websites.filter((w) => w.settings.disableAutofill).length,
    },
    {
      key: 'security.posture.allowlists',
      count: websites.filter((w) => w.settings.domainAllowlist.length > 0).length,
    },
    {
      key: 'security.posture.persistence',
      count: websites.filter((w) => w.settings.sessionPersistence).length,
    },
  ];

  const browser = app.status?.browser ?? null;
  const threatKeys: I18nKey[] = [
    'security.threats.item1',
    'security.threats.item2',
    'security.threats.item3',
    'security.threats.item4',
    'security.threats.item5',
    'security.threats.item6',
    'security.threats.item7',
    'security.threats.item8',
  ];

  return (
    <div className="enter mx-auto w-full max-w-[1280px] px-6 py-6 lg:px-8 lg:py-8">
      <div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
          {t('security.title')}
        </h1>
        <p className="mt-1.5 max-w-[66ch] text-sm leading-relaxed text-muted">
          {t('security.subtitle')}
        </p>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <section
            className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
            aria-labelledby="security-posture-title"
          >
            <h2 id="security-posture-title" className="text-[15px] font-semibold text-ink">
              {t('security.posture.title')}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">{t('security.posture.subtitle')}</p>
            {total === 0 ? (
              <p className="mt-5 rounded-xl border border-dashed border-line-strong bg-bg/40 px-4 py-5 text-[13px] leading-relaxed text-muted">
                {t('security.posture.empty')}
              </p>
            ) : (
              <ul className="mt-5 flex flex-col gap-4">
                {rows.map((row) => {
                  const percent = total > 0 ? Math.round((row.count / total) * 100) : 0;
                  return (
                    <li key={row.key}>
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="text-[13px] text-ink">{t(row.key)}</span>
                        <span className="tabular shrink-0 text-xs text-muted">
                          {t('security.posture.of', { count: row.count, total })}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden="true">
                        <div
                          className="h-full rounded-full bg-accent transition-[width] duration-300"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section
            className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
            aria-labelledby="security-browser-title"
          >
            <h2 id="security-browser-title" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <AppWindow className="h-4 w-4 text-accent" aria-hidden="true" />
              {t('security.browser.title')}
            </h2>
            <div className="mt-3.5">
              {browser === null ? (
                <p className="text-[13px] text-muted">{t('common.loading')}</p>
              ) : browser.available ? (
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
                  <p className="text-[13px] leading-relaxed text-ink">
                    {t('security.browser.available', { name: browser.name ?? 'Chromium' })}
                  </p>
                </div>
              ) : (
                <Callout tone="warn">{t('security.browser.missing')}</Callout>
              )}
            </div>
          </section>
        </div>

        <section
          className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
          aria-labelledby="security-threats-title"
        >
          <h2 id="security-threats-title" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <ShieldAlert className="h-4 w-4 text-accent" aria-hidden="true" />
            {t('security.threats.title')}
          </h2>
          <ul className="mt-4 flex flex-col gap-3.5">
            {threatKeys.map((key, index) => (
              <li key={key} className="flex items-start gap-3 text-[13px] leading-relaxed">
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-muted"
                  aria-hidden="true"
                >
                  {index === 6 ? <TriangleAlert className="h-3 w-3" /> : <Info className="h-3 w-3" />}
                </span>
                <span className={index === 6 ? 'text-ink' : 'text-muted'}>{t(key)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
