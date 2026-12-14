import {
  type KnownCodes,
  type Question,
  type QuestionId,
  type QuestionState,
  answerOf,
  applyAnswers,
  questionFlow,
} from './questions.js';

/**
 * Answers for another person (ADR-0045): a case member answers questions for a person they do
 * not keep. Each answer is an answer proposal, attributed to its author; on a question the
 * person's keeper has not answered, the newest one counts at once as the initial answer. The
 * keeper's own answer always wins.
 */

/** A proposal's life: open until the keeper accepts or declines it, or saves the question otherwise. */
export const proposalStatuses = ['open', 'accepted', 'declined', 'superseded'] as const;
export type ProposalStatus = (typeof proposalStatuses)[number];

/** The state of a person nobody answered for yet. */
export const emptyQuestionState: QuestionState = {
  facts: {},
  dependsOn: null,
  finances: undefined,
  assets: [],
  relationships: [],
};

/** An open answer proposal: one author's answer to one question for one person. */
export interface OpenProposal {
  readonly id: string;
  readonly questionId: QuestionId;
  readonly author: string;
  /** The answer as the questionnaire sends it. */
  readonly answer: unknown;
  /** When it was made, as an ISO timestamp; the newest initial answer wins. */
  readonly proposedAt: string;
}

/** What the merge checks a proposal against, besides the classifications' codes. */
export interface ProposalContext {
  readonly known: KnownCodes;
  /** The person the proposals are for. */
  readonly personId: string;
  /** Every person of the case, whom a dependence answer may name. */
  readonly people: ReadonlySet<string>;
  /** The questions the keeper saved, "Não sei" and "no" included, as far as the viewer sees. */
  readonly answered: ReadonlySet<string>;
}

export interface EffectiveAnswers {
  readonly state: QuestionState;
  /** The proposals that count as the initial answer of a question the keeper has not answered. */
  readonly initial: readonly OpenProposal[];
}

/**
 * Whether another member may answer the question: the assets and relationships questions edit
 * rows by ID, which the co-owner and either-end flows already share, so they stay the keeper's.
 */
export const proposable = (question: Question) =>
  question.target.kind !== 'assets' && question.target.kind !== 'relationships';

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Whether the answer leaves the question unanswered: "Não sei", or a completeness marker's "no".
 * Sent for another person, it proposes nothing.
 */
export const readsAsNoAnswer = (question: Question, answer: unknown) =>
  answer === null ||
  answer === undefined ||
  ((question.target.kind === 'marker' || question.target.kind === 'assetsMarker') &&
    answer !== true);

/**
 * Whether an answer may be proposed for the person: a question another member may answer, an
 * answer (see `readsAsNoAnswer`), no list item linking a business (the author does not see the
 * person's assets), and dependence only on other people of the case, each once. The answer's own
 * shape and codes are `applyAnswers`'s to check.
 */
export function proposalFits(
  question: Question,
  answer: unknown,
  { personId, people }: Pick<ProposalContext, 'personId' | 'people'>,
): boolean {
  if (!proposable(question) || readsAsNoAnswer(question, answer)) return false;
  const { input, target } = question;
  if (input.kind === 'list') {
    const businesses = input.fields
      .filter((field) => field.input.kind === 'business')
      .map(({ key }) => key);
    if (
      Array.isArray(answer) &&
      answer.some((item) => isRecord(item) && businesses.some((key) => item[key] !== undefined))
    ) {
      return false;
    }
  }
  if (target.kind === 'dependence') {
    return (
      Array.isArray(answer) &&
      new Set(answer).size === answer.length &&
      answer.every((id) => typeof id === 'string' && id !== personId && people.has(id))
    );
  }
  return true;
}

/** Whether the keeper answered the question: saved it, or holds an answer to it. */
export const keeperAnswered = (
  question: Question,
  state: QuestionState,
  answered: ReadonlySet<string>,
) => answered.has(question.id) || answerOf(question, state) !== undefined;

const newestFirst = (a: OpenProposal, b: OpenProposal) =>
  b.proposedAt.localeCompare(a.proposedAt) || b.id.localeCompare(a.id);

/**
 * A person's answers as they count: the keeper's own, and on each question the keeper has not
 * answered, the newest open proposal that still fits it. A proposal that no longer fits (the
 * question changed, a person it names left the case) is skipped, so nothing invalid reaches the
 * results.
 */
export function effectiveAnswers(
  state: QuestionState,
  proposals: readonly OpenProposal[],
  context: ProposalContext,
): EffectiveAnswers {
  let effective = state;
  const initial: OpenProposal[] = [];
  for (const question of questionFlow) {
    if (!proposable(question) || keeperAnswered(question, state, context.answered)) continue;
    const candidates = proposals
      .filter(({ questionId }) => questionId === question.id)
      .sort(newestFirst);
    for (const candidate of candidates) {
      if (!proposalFits(question, candidate.answer, context)) continue;
      const applied = applyAnswers(
        effective,
        [{ questionId: question.id, answer: candidate.answer }],
        context.known,
      );
      if (!applied.ok || answerOf(question, applied.state) === undefined) continue;
      effective = applied.state;
      initial.push(candidate);
      break;
    }
  }
  return { state: effective, initial };
}

/** Whether the answer, applied to the state, reads the same as the state's own answer. */
export function answerReadsAs(
  question: Question,
  state: QuestionState,
  questionId: QuestionId,
  answer: unknown,
  known: KnownCodes,
): boolean {
  const current = answerOf(question, state);
  if (current === undefined) return false;
  const applied = applyAnswers(state, [{ questionId, answer }], known);
  return (
    applied.ok && JSON.stringify(answerOf(question, applied.state)) === JSON.stringify(current)
  );
}

/**
 * Whether the keeper, saving the question, kept the proposal's answer: what they saved reads the
 * same once the proposal's answer is applied to it. "Não sei" keeps nothing.
 */
export const proposalKept = (
  question: Question,
  saved: QuestionState,
  proposal: OpenProposal,
  known: KnownCodes,
) => answerReadsAs(question, saved, proposal.questionId, proposal.answer, known);

/**
 * A proposal's answer as the questionnaire shows an answer, read on its own; undefined when it
 * no longer fits the question.
 */
export function shownProposal(
  question: Question,
  { questionId, answer }: Pick<OpenProposal, 'questionId' | 'answer'>,
  known: KnownCodes,
): unknown {
  const applied = applyAnswers(emptyQuestionState, [{ questionId, answer }], known);
  return applied.ok ? answerOf(question, applied.state) : undefined;
}
