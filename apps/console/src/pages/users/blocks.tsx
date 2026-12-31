// The two layout pieces of the member detail (design 06 §9.5): a titled block, and a label and value row.
import { useId, type ReactNode } from 'react';
import { CARD } from '../look';

export function Block({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className={`grid content-start gap-2 ${CARD}`}>
      <h2 id={heading} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <dl className="flex flex-wrap gap-x-3">
      <dt className="font-medium">{label}</dt>
      <dd>{children}</dd>
    </dl>
  );
}
