import { useEffect, useState } from 'react';

type CopyState = 'idle' | 'copied' | 'failed';

/**
 * Copies the text to the clipboard; `copied` falls back to `idle` after two seconds, and any
 * state reads `idle` once the text is no longer the one copied.
 */
export function useCopy(text: string) {
  const [result, setResult] = useState<{ readonly state: CopyState; readonly text: string }>({
    state: 'idle',
    text,
  });
  const state = result.text === text ? result.state : 'idle';
  const setState = (next: CopyState) => {
    setResult({ state: next, text });
  };

  useEffect(() => {
    if (state !== 'copied') return;
    const timer = setTimeout(() => {
      setResult((current) => ({ ...current, state: 'idle' }));
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);

  const copy = () => {
    // Inside the promise, so a browser without the clipboard API lands in `failed` too.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => {
          setState('copied');
        },
        () => {
          setState('failed');
        },
      );
  };

  return { state, copy };
}
