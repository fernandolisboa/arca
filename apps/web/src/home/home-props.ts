import type { CaseView } from '@arca/api-contract/client';
import type { HomeSummary } from './summary.js';

/** What a home style renders for a confirmed account: the same facts whatever the style. */
export interface HomeProps {
  readonly name: string | undefined;
  /** The case; null without one, undefined while it loads. */
  readonly view: CaseView | null | undefined;
  /** Undefined until the case, its questions and the brief have been read. */
  readonly summary: HomeSummary | undefined;
  readonly briefUpdatedAt: string | undefined;
  readonly admin: boolean;
}

/** Whether the viewer is in a case; undefined while it loads, so nothing shows the no-case words. */
export function inCaseOf(view: HomeProps['view']): boolean | undefined {
  return view === undefined ? undefined : view !== null;
}
