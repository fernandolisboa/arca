import type { useTranslation } from 'react-i18next';

/**
 * The words a stored document is written out with: what the screen and the files built in the
 * browser share, so a file can be built and tested without React. `useKnowledgeWords` gives them.
 */
export interface DocumentWords {
  readonly t: ReturnType<typeof useTranslation<'translation'>>['t'];
  readonly language: string;
  readonly list: (items: readonly string[]) => string;
  readonly country: (code: string) => string;
  readonly date: (value: string) => string;
  readonly money: (amount: string, currency: string) => string;
  readonly duration: (value: string) => string;
}
