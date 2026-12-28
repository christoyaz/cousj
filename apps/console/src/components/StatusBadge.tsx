// The status badge (design 06 §8.2): one tint and one icon per state and the caller's translated label, so a
// state is never told by colour alone (09 DoD X2). The colours are the token variables of tokens.css (07 §10).
import {
  Circle,
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'border-border bg-muted text-muted-foreground',
  info: 'border-secondary bg-secondary text-secondary-foreground',
  success: 'border-success-container bg-success-container text-on-success-container',
  warning: 'border-warning-container bg-warning-container text-on-warning-container',
  error: 'border-error-container bg-error-container text-on-error-container',
};

const TONE_ICONS = {
  neutral: Circle,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
} satisfies Record<StatusTone, unknown>;

export function StatusBadge({
  tone,
  label,
  icon,
}: {
  tone: StatusTone;
  label: string;
  /** A state with its own drawing takes it in place of its tone's. */
  icon?: LucideIcon | undefined;
}) {
  const Icon = icon ?? TONE_ICONS[tone];
  return (
    <span
      data-tone={tone}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${TONE_CLASSES[tone]}`}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}
