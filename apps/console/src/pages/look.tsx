// Look B's shared classes and the back arrow for the member and report pages (design 07 §10): a white card
// with the card shadow, a radio row that is tinted once picked, and the red outline of a button that opens a
// confirm which cannot be undone.
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

export const CARD = 'rounded-lg bg-card p-4 shadow-card';
export const CHOICE =
  'flex min-h-12 items-center gap-3 rounded-md px-3 has-checked:bg-secondary has-checked:text-secondary-foreground';
export const RADIO = 'size-5 shrink-0 accent-primary';
export const DESTRUCTIVE_OUTLINE = 'border-destructive text-destructive';
export const SELECT =
  'min-h-12 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring';
export const LINK =
  'inline-flex min-h-12 items-center rounded-md text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring';

/** The arrow that stands before a detail page's title; its name says where it goes. */
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ArrowLeft aria-hidden="true" className="size-6" />
    </Link>
  );
}

/** A plain table (one the DataTable does not draw): the same white card and grey header row. */
export const TABLE_CARD = 'overflow-x-auto rounded-lg bg-card shadow-card';
export const HEAD_ROW = 'border-b border-border bg-page text-xs text-muted-foreground';
export const CELL = 'px-4 py-2';
/** The title with the page's main action or its filters on the same line. */
export const TITLE_ROW = 'flex flex-wrap items-end justify-between gap-4';
