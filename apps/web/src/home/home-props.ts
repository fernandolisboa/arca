import type { CaseView } from '@arca/api-contract/client';
import type { HomeSummary } from './summary.js';

/** What a home style renders for a confirmed account: the same facts whatever the style. */
export interface HomeProps {
  /** The viewer's name in the case, once there is one. */
  readonly name: string | undefined;
  /** The case; null without one, undefined while it loads. */
  readonly view: CaseView | null | undefined;
  /** Undefined until the case, its questions and the brief have been read. */
  readonly summary: HomeSummary | undefined;
  /** When the viewer's family brief was last saved, if there is one. */
  readonly briefUpdatedAt: string | undefined;
  readonly admin: boolean;
}
