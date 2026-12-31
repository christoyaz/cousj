// The rows of a member search (design 06 §9.5): one white card, a line per member, the initials first.
import { CARD } from './look';

export const HIT_LIST = `${CARD} divide-y divide-border !p-0`;
export const HIT_ROW =
  'flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 @2xl:grid @2xl:grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)]';

export function Initials({ name }: { name: string }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0])
    .join('')
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground"
    >
      {letters}
    </span>
  );
}
