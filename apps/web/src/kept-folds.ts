import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';

type Folds = Readonly<Record<string, boolean>>;

const none: Folds = {};

/** The folds opened or closed on each visit to a screen, in the page's memory only. */
const kept = new Map<string, Folds>();

/** What a visit left open or closed; an account that ends or changes takes it along. */
export const keptFolds = {
  of: (visit: string): Folds => kept.get(visit) ?? none,
  set(visit: string, fold: string, open: boolean) {
    kept.set(visit, { ...kept.get(visit), [fold]: open });
  },
  forget() {
    kept.clear();
  },
};

export interface FoldState {
  /** Whether a fold is open, or `fallback` while the person has not touched it. */
  readonly isOpen: (fold: string, fallback: boolean) => boolean;
  readonly set: (fold: string, open: boolean) => void;
}

/**
 * A screen's folds. Going back to a visit finds them as they were, so the page is as tall and the
 * scroll lands where it was; a new visit, such as from a link, starts over. Under a `filter`, they
 * last only while its text does, so a group closed in one search never hides what the next finds.
 */
export function useKeptFolds(filter = ''): FoldState {
  const router = useRouter();
  // Read once: leaving moves the location before this screen goes.
  const [visit] = useState(() => router.state.location.state.__TSR_key ?? '');
  const [own, setOwn] = useState(() => keptFolds.of(visit));
  const [filtered, setFiltered] = useState({ filter: '', folds: none });
  if (filtered.filter !== filter) setFiltered({ filter, folds: none });
  const folds = filter === '' ? own : filtered.folds;
  return {
    isOpen: (fold, fallback) => folds[fold] ?? fallback,
    set(fold, open) {
      if (filter !== '') {
        setFiltered({ filter, folds: { ...filtered.folds, [fold]: open } });
        return;
      }
      keptFolds.set(visit, fold, open);
      setOwn(keptFolds.of(visit));
    },
  };
}
