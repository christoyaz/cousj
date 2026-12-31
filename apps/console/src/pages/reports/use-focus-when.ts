import { useEffect, useRef } from 'react';

/**
 * Puts keyboard focus on a heading (or what `T` names) once `on` turns true: the control that was pressed is gone by then, and focus
 * would fall to the page body (WCAG 2.4.3). After a tick, so a closing dialog has given focus back first.
 */
export function useFocusWhen<T extends HTMLElement = HTMLHeadingElement>(on: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!on) return undefined;
    const timer = setTimeout(() => ref.current?.focus());
    return () => clearTimeout(timer);
  }, [on]);
  return ref;
}
