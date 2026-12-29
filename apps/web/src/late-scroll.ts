import { useElementScrollRestoration, useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';

const takeovers = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * The router restores the scroll as soon as a page renders. A page that still waits for its data is
 * too short for that, so this returns it to the same place once it is tall enough, unless the person
 * scrolls first.
 */
export function useLateScroll(): void {
  const visit = useRouterState({ select: (state) => state.resolvedLocation?.state.__TSR_key });
  const top = useElementScrollRestoration({ getElement: () => window })?.scrollY ?? 0;

  useEffect(() => {
    if (visit === undefined || top === 0) return;
    const page = document.documentElement;
    const stop = () => {
      observer.disconnect();
      for (const event of takeovers) window.removeEventListener(event, stop);
    };
    const observer = new ResizeObserver(() => {
      if (page.scrollHeight - page.clientHeight < top) return;
      window.scrollTo({ top });
      stop();
    });
    observer.observe(document.body);
    for (const event of takeovers) window.addEventListener(event, stop, { passive: true });
    return stop;
  }, [visit, top]);
}
