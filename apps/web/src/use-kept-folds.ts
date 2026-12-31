import { useState } from 'react';

type Folds = Readonly<Record<string, boolean>>;

/** Which folds of each screen the person opened or closed; the page's own memory, never stored. */
const kept = new Map<string, Folds>();

/**
 * The folds a person opened or closed on a screen, by their key. They outlive the screen, so going
 * back to it finds the same height and the scroll lands where it was. A key left alone is
 * undefined: the screen decides.
 */
export function useKeptFolds(screen: string) {
  const [folds, setFolds] = useState<Folds>(() => kept.get(screen) ?? {});
  const setFold = (key: string, open: boolean) => {
    const next = { ...kept.get(screen), [key]: open };
    kept.set(screen, next);
    setFolds(next);
  };
  return [folds, setFold] as const;
}
