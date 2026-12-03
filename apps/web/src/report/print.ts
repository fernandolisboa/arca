import { useEffect } from 'react';

/**
 * Prints a report in the light colours of the reader's own theme: paper drops backgrounds, so a
 * dark theme's light ink would vanish on it. The mode comes back once the print dialog closes.
 */
export function usePrintInLight() {
  useEffect(() => {
    const root = document.documentElement;
    let mode: string | undefined;
    let printing = false;
    const before = () => {
      if (printing) return;
      printing = true;
      mode = root.dataset['mode'];
      root.dataset['mode'] = 'light';
    };
    const after = () => {
      if (!printing) return;
      printing = false;
      if (mode === undefined) delete root.dataset['mode'];
      else root.dataset['mode'] = mode;
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
}
