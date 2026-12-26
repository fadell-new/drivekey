import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertTriangle, Check, Info, Loader2, X } from 'lucide-react';
import { useI18n } from '../i18n';
import type { AccountColor, AccountIcon } from '../lib/types';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'border border-accent-strong bg-accent-strong text-white shadow-[0_1px_0_rgb(255_255_255/0.14)_inset] hover:brightness-110 active:brightness-95',
  secondary:
    'border border-line-strong bg-raised text-ink hover:border-faint/70 hover:bg-line/60 active:bg-line',
  ghost: 'border border-transparent text-muted hover:bg-raised hover:text-ink active:bg-line/60',
  danger:
    'border border-danger/30 bg-danger-soft text-danger hover:border-danger/50 hover:bg-danger/15 active:bg-danger/20',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-[13px]',
  md: 'h-10 gap-2 rounded-[10px] px-4 text-sm',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,border-color,color,filter,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:cursor-not-allowed disabled:opacity-50',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 'sm' | 'md';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, size = 'md', className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-8 w-8' : 'h-9 w-9',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------

export const inputClass =
  'h-10 w-full rounded-[10px] border border-line bg-bg/70 px-3 text-sm text-ink transition-[border-color,box-shadow,background-color] duration-150 hover:border-line-strong focus:border-accent focus:bg-bg focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-55 aria-[invalid=true]:border-danger aria-[invalid=true]:focus:border-danger aria-[invalid=true]:focus:ring-danger/25';

export const textareaClass = cn(inputClass, 'h-auto min-h-[84px] resize-y py-2.5 leading-relaxed');

export const selectClass = cn(
  inputClass,
  'appearance-none bg-[length:16px_16px] bg-[right_0.65rem_center] bg-no-repeat pr-9',
);

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function TextInput({ className, ...rest }, ref) {
    return <input ref={ref} className={cn(inputClass, className)} {...rest} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cn(textareaClass, className)} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...rest }, ref) {
    return (
      <select ref={ref} className={cn(selectClass, className)} {...rest}>
        {children}
      </select>
    );
  },
);

export interface FieldRenderProps {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}

export interface FieldProps {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  optionalLabel?: string;
  counter?: string;
  className?: string;
  children: (props: FieldRenderProps) => ReactNode;
}

export function Field({
  id,
  label,
  hint,
  error,
  optional,
  optionalLabel,
  counter,
  className,
  children,
}: FieldProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-ink">
          {label}
          {optional ? (
            <span className="ml-2 text-xs font-normal text-faint">{optionalLabel}</span>
          ) : null}
        </label>
        {counter ? (
          <span className="tabular text-[11px] text-faint" aria-live="off">
            {counter}
          </span>
        ) : null}
      </div>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint ? (
        <p id={hintId} className="text-xs leading-relaxed text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-xs leading-relaxed text-danger" role="alert">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Switch
// ---------------------------------------------------------------------------

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  tone?: 'default' | 'danger';
}

export function Switch({ checked, onCheckedChange, label, description, disabled, tone = 'default' }: SwitchProps) {
  const reactId = useId();
  const labelId = `${reactId}-label`;
  const descId = `${reactId}-desc`;
  return (
    <div className="flex items-start justify-between gap-6 py-3.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <span
          id={labelId}
          className={cn('block text-sm font-medium', tone === 'danger' && checked ? 'text-danger' : 'text-ink')}
        >
          {label}
        </span>
        {description ? (
          <p id={descId} className="mt-0.5 max-w-[62ch] text-xs leading-relaxed text-muted">
            {description}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50',
          checked
            ? tone === 'danger'
              ? 'border-danger bg-danger/80'
              : 'border-accent-strong bg-accent-strong'
            : 'border-line-strong bg-raised hover:border-faint',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform duration-200 ease-out',
            checked ? 'translate-x-[21px]' : 'translate-x-[2px]',
          )}
        />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Badge / status chip
// ---------------------------------------------------------------------------

type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'outline';

const badgeTones: Record<BadgeTone, string> = {
  neutral: 'border-line bg-raised text-muted',
  accent: 'border-accent/25 bg-accent-soft text-accent',
  ok: 'border-ok/25 bg-ok-soft text-ok',
  warn: 'border-warn/30 bg-warn-soft text-warn',
  danger: 'border-danger/25 bg-danger-soft text-danger',
  outline: 'border-line-strong bg-transparent text-muted',
};

export function Badge({
  tone = 'neutral',
  children,
  className,
  icon,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  icon?: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium leading-5',
        badgeTones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Callout
// ---------------------------------------------------------------------------

type CalloutTone = 'info' | 'warn' | 'danger' | 'ok' | 'accent';

const calloutStyles: Record<CalloutTone, { box: string; icon: string }> = {
  info: { box: 'border-line-strong bg-raised text-ink', icon: 'text-muted' },
  accent: { box: 'border-accent/25 bg-accent-soft text-ink', icon: 'text-accent' },
  ok: { box: 'border-ok/25 bg-ok-soft text-ink', icon: 'text-ok' },
  warn: { box: 'border-warn/30 bg-warn-soft text-ink', icon: 'text-warn' },
  danger: { box: 'border-danger/30 bg-danger-soft text-ink', icon: 'text-danger' },
};

export function Callout({
  tone = 'info',
  title,
  children,
  action,
  icon,
  className,
  role,
}: {
  tone?: CalloutTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
  role?: 'alert' | 'status';
}) {
  const style = calloutStyles[tone];
  const defaultIcon =
    tone === 'danger' || tone === 'warn' ? (
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
    ) : tone === 'ok' ? (
      <Check className="h-4 w-4" aria-hidden="true" />
    ) : (
      <Info className="h-4 w-4" aria-hidden="true" />
    );
  return (
    <div
      role={role ?? (tone === 'danger' ? 'alert' : undefined)}
      className={cn('flex items-start gap-3 rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed', style.box, className)}
    >
      <span className={cn('mt-0.5 shrink-0', style.icon)}>{icon ?? defaultIcon}</span>
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        {children ? <div className={cn('text-muted', Boolean(title) && 'mt-0.5')}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Spinner
// ---------------------------------------------------------------------------

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span className="inline-flex items-center gap-2" role={label ? 'status' : undefined}>
      <Loader2 className={cn('h-4 w-4 animate-spin text-accent', className)} aria-hidden="true" />
      {label ? <span className="text-xs text-muted">{label}</span> : null}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
  initialFocusRef?: React.RefObject<HTMLElement>;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = 'max-w-[460px]',
  initialFocusRef,
}: ModalProps) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusTarget =
      initialFocusRef?.current ??
      panel?.querySelector<HTMLElement>('[data-autofocus]') ??
      panel?.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])',
      );
    focusTarget?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [open, initialFocusRef]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-5">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
        aria-hidden="true"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          'enter-scale relative flex max-h-[calc(100vh-2.5rem)] w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop',
          maxWidth,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 pb-4 pt-5">
          <div>
            <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 max-w-[52ch] text-[13px] leading-relaxed text-muted">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton label={t('common.close')} onClick={onClose} size="sm" className="-mr-1.5 -mt-1">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-line bg-raised/50 px-6 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Account avatar (color + icon)
// ---------------------------------------------------------------------------

const colorClasses: Record<AccountColor, string> = {
  blue: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25',
  violet: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/25',
  emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25',
  rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25',
  slate: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/25',
};

export const ACCOUNT_COLOR_DOT: Record<AccountColor, string> = {
  blue: 'bg-blue-500',
  violet: 'bg-violet-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  slate: 'bg-slate-500',
};

const iconPaths: Record<AccountIcon, ReactNode> = {
  letter: null,
  user: (
    <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-7 8a7 7 0 0 1 14 0" />
  ),
  shield: <path d="M12 3 5 6v5c0 4.4 2.9 8.4 7 10 4.1-1.6 7-5.6 7-10V6l-7-3Zm-2 9 1.6 1.6L15 10.2" />,
  star: <path d="m12 3.5 2.6 5.3 5.9.8-4.3 4.1 1 5.8-5.2-2.7L6.8 19.5l1-5.8-4.3-4.1 5.9-.8L12 3.5Z" />,
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8-8 2 2-1.5 1.5 1.5 1.5-2 2-1.5-1.5-1.5 1.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </>
  ),
};

export function AccountAvatar({
  color,
  icon,
  initial,
  size = 'md',
  className,
}: {
  color: AccountColor;
  icon: AccountIcon;
  initial?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 rounded-lg text-[13px]'
      : size === 'lg'
        ? 'h-12 w-12 rounded-xl text-base'
        : size === 'xl'
          ? 'h-14 w-14 rounded-2xl text-lg'
          : 'h-10 w-10 rounded-[10px] text-sm';
  const glyphSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' || size === 'xl' ? 'h-5 w-5' : 'h-[18px] w-[18px]';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center border font-semibold uppercase',
        colorClasses[color],
        sizeClass,
        className,
      )}
    >
      {icon === 'letter' ? (
        <span>{initial?.trim().slice(0, 1).toUpperCase() || '•'}</span>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={glyphSize}>
          {iconPaths[icon]}
        </svg>
      )}
    </span>
  );
}
