import type { CalendarDate } from '../calendar/calendar-date.js';
import { parseDuration } from '../calendar/duration.js';
import { type DateValue, elapsedSinceValue } from '../calendar/partial-date.js';
import type { QuestionId, QuestionState, RelationshipRow } from './questions.js';
import type { CaseSnapshot } from './snapshot.js';

/**
 * The age from which the guided questions ask about marriages, stable unions and own children
 * first, like any other (ADR-0036). Below it they wait apart, unanswered: the age orders questions
 * and never answers one, so the engine still reads those facts as unknown.
 */
export const unionQuestionsFromAge = 14;

const unionAge = parseDuration(`P${String(unionQuestionsFromAge)}Y`);

export const unionQuestions: ReadonlySet<QuestionId> = new Set<QuestionId>([
  'allSpouses',
  'allPartners',
  'allChildren',
]);

/** Below the age on every date the birth date could be; an unknown one reads as an adult. */
const belowUnionAge = (birthDate: DateValue | undefined, at: CalendarDate) =>
  birthDate !== undefined && elapsedSinceValue(birthDate, unionAge, at) === false;

interface Link {
  readonly kind: 'spouse' | 'partner' | 'parent';
  readonly from: string;
  readonly to: string;
}

const hasUnionOrChild = (personId: string, links: readonly Link[]) =>
  links.some(({ kind, from, to }) => from === personId || (kind !== 'parent' && to === personId));

/**
 * Whether an unanswered question of the person waits apart instead of being asked first. Someone
 * with a union or a child already recorded is asked like an adult.
 */
export function askedLater(
  questionId: QuestionId,
  { facts, relationships }: Pick<QuestionState, 'facts' | 'relationships'>,
  personId: string,
  at: CalendarDate,
): boolean {
  return (
    unionQuestions.has(questionId) &&
    belowUnionAge(facts.birthDate, at) &&
    !hasUnionOrChild(
      personId,
      relationships.map(({ relationship }) => relationship),
    )
  );
}

/** The age from which the guided questions stop asking a parent link's custody (ADR-0036). */
export const custodyQuestionUntilAge = 18;

const custodyAge = parseDuration(`P${String(custodyQuestionUntilAge)}Y`);

/**
 * The parent links whose child is an adult on every date the birth date could be, so their custody
 * is not asked; an unknown birth date still asks. Like the age above, it only chooses questions: an
 * answer stored before stays, and the engine reads what is stored.
 */
export function linksToAdultChildren(
  relationships: readonly RelationshipRow[],
  birthDateOf: (personId: string) => DateValue | undefined,
  at: CalendarDate,
): string[] {
  return relationships.flatMap(({ id, relationship: { kind, to } }) => {
    if (kind !== 'parent') return [];
    const birthDate = birthDateOf(to);
    return birthDate !== undefined && elapsedSinceValue(birthDate, custodyAge, at) === true
      ? [id]
      : [];
  });
}

/** The snapshot's people whose union questions wait apart, by the same rule. */
export function peopleAskedLater({
  people,
  relationships,
  recordedOn,
}: Pick<CaseSnapshot, 'people' | 'relationships' | 'recordedOn'>): ReadonlySet<string> {
  const links = relationships.map((edge): Link =>
    edge.kind === 'parent'
      ? { kind: edge.kind, from: edge.parent, to: edge.child }
      : { kind: edge.kind, from: edge.people[0], to: edge.people[1] },
  );
  return new Set(
    people
      .filter(
        ({ id, birthDate }) => !hasUnionOrChild(id, links) && belowUnionAge(birthDate, recordedOn),
      )
      .map(({ id }) => id),
  );
}
