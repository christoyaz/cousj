// Look B's whole-window screen (design 07 §10): one white card in the middle of the page colour, for the pages
// outside the shell (sign-in, the second factor, no access, the sign-in's return and the start-up failure).
import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';

export function Screen({ children, className, ...card }: ComponentProps<'div'>) {
  return (
    <main className="grid min-h-screen place-items-center bg-page p-4 font-sans text-foreground sm:p-6">
      <div
        className={cn('grid w-full max-w-md gap-4 rounded-lg bg-card p-6 shadow-card', className)}
        {...card}
      >
        {children}
      </div>
    </main>
  );
}
