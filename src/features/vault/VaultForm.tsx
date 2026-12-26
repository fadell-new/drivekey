import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { useI18n } from '../../i18n';
import { api, normalizeAppError } from '../../lib/api';
import { errorText, type TranslateFn } from '../../lib/errors';
import { passwordStrength } from '../../lib/format';
import type { AppError } from '../../lib/types';
import { Button, Callout, Field, TextInput, cn } from '../../components/ui';

const STRENGTH_KEYS = [
  'vault.strength.weak',
  'vault.strength.weak',
  'vault.strength.fair',
  'vault.strength.good',
  'vault.strength.strong',
] as const;

export function VaultForm({
  mode,
  onSuccess,
}: {
  mode: 'setup' | 'unlock';
  onSuccess: () => void;
}) {
  const { t } = useI18n();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [localError, setLocalError] = useState<{
    field: 'password' | 'confirm';
    message: string;
  } | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const passwordId = `${baseId}-password`;
  const confirmId = `${baseId}-confirm`;

  useEffect(() => {
    passwordRef.current?.focus();
  }, []);

  const strength = passwordStrength(password);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLocalError(null);
    if (mode === 'setup') {
      if ([...password].length < 10) {
        setLocalError({ field: 'password', message: t('vault.tooShort', { n: 10 }) });
        return;
      }
      if (password !== confirm) {
        setLocalError({ field: 'confirm', message: t('vault.mismatch') });
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === 'setup') {
        await api.vaultInitialize(password);
      } else {
        await api.vaultUnlock(password);
      }
      setPassword('');
      setConfirm('');
      onSuccess();
    } catch (err) {
      setError(normalizeAppError(err));
    } finally {
      setBusy(false);
    }
  }

  function renderPasswordInput(
    id: string,
    value: string,
    onChange: (value: string) => void,
    describedBy: string | undefined,
    invalid: boolean,
    autoComplete: string,
    placeholder: string,
    inputRef?: React.Ref<HTMLInputElement>,
  ) {
    return (
      <div className="relative">
        <TextInput
          ref={inputRef}
          id={id}
          data-autofocus={inputRef ? true : undefined}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          autoComplete={autoComplete}
          spellCheck={false}
          autoCapitalize="off"
          placeholder={placeholder}
          className="pr-11"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? t('vault.hide') : t('vault.show')}
          aria-pressed={show}
          title={show ? t('vault.hide') : t('vault.show')}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-[10px] text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {show ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {error ? <Callout tone="danger">{errorText(t, error)}</Callout> : null}

      <Field
        id={passwordId}
        label={mode === 'setup' ? t('vault.newPasswordLabel') : t('vault.passwordLabel')}
        hint={
          mode === 'setup'
            ? t('vault.setupSubtitle')
            : t('vault.unlockSubtitle')
        }
        error={localError?.field === 'password' ? localError.message : undefined}
      >
        {({ describedBy, invalid }) =>
          renderPasswordInput(
            passwordId,
            password,
            (value) => {
              setPassword(value);
              if (localError?.field === 'password') setLocalError(null);
            },
            describedBy,
            invalid,
            mode === 'setup' ? 'new-password' : 'current-password',
            '••••••••••••',
            passwordRef,
          )
        }
      </Field>

      {mode === 'setup' ? (
        <>
          <div aria-live="polite" className="flex items-center gap-3">
            <div className="flex flex-1 gap-1" aria-hidden="true">
              {[1, 2, 3, 4].map((step) => (
                <span
                  key={step}
                  className={cn(
                    'h-1 flex-1 rounded-full transition-colors',
                    strength >= step
                      ? strength <= 1
                        ? 'bg-danger'
                        : strength === 2
                          ? 'bg-warn'
                          : 'bg-ok'
                      : 'bg-line',
                  )}
                />
              ))}
            </div>
            <span className="w-20 text-right text-xs text-muted">
              {password ? t(STRENGTH_KEYS[strength]) : t('vault.strengthLabel')}
            </span>
          </div>
          <Field
            id={confirmId}
            label={t('vault.confirmLabel')}
            error={localError?.field === 'confirm' ? localError.message : undefined}
          >
            {({ describedBy, invalid }) =>
              renderPasswordInput(
                confirmId,
                confirm,
                (value) => {
                  setConfirm(value);
                  if (localError?.field === 'confirm') setLocalError(null);
                },
                describedBy,
                invalid,
                'new-password',
                '••••••••••••',
              )
            }
          </Field>
        </>
      ) : null}

      <Button
        type="submit"
        variant="primary"
        loading={busy}
        icon={<Lock className="h-4 w-4" aria-hidden="true" />}
        className="mt-1 w-full"
      >
        {busy
          ? mode === 'setup'
            ? t('vault.creating')
            : t('vault.unlocking')
          : mode === 'setup'
            ? t('vault.create')
            : t('vault.unlock')}
      </Button>

      {mode === 'setup' ? (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
          <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span>{t('vault.limits.item4', { seconds: 30 })}</span>
        </p>
      ) : null}
    </form>
  );
}

export function vaultStrengthLabel(t: TranslateFn, password: string): string {
  const score = passwordStrength(password);
  return score === 0 ? t('vault.strengthLabel') : t(STRENGTH_KEYS[score]);
}
