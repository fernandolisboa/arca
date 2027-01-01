import { type CaseEvaluations, unionQuestionsFromAge } from '@arca/api-contract/client';
import { Disclosure, cardClass } from '@arca/ui';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { useKeptFolds } from '../kept-folds.js';
import { textLinkClass } from '../forms/text-link.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { type DecisiveQuestion, type PersonQuestions, questionGroups } from './questions.js';

interface NamedProps {
  readonly name: (id: string) => string;
  readonly words: KnowledgeWords;
}

const questionSearch = ({ personId, question }: DecisiveQuestion) =>
  ({ person: personId, question, from: 'routes' }) as const;

/** The fold with the questions past the first ones. */
const questionsFold = 'questions';

/** The few questions that change most results, with the rest folded, so the routes stay in view. */
export function DecisiveQuestions({
  evaluations: { questions, laterQuestions },
  name,
  words,
}: NamedProps & {
  readonly evaluations: Pick<CaseEvaluations, 'questions' | 'laterQuestions'>;
}) {
  const { t } = words;
  const titleId = useId();
  const folds = useKeptFolds();
  const { top, rest, restCount } = questionGroups(questions);
  const answerable = laterQuestions.find(({ kept }) => kept);
  return (
    <section aria-labelledby={titleId} className={`${cardClass} flex flex-col gap-3 p-4`}>
      <div className="flex flex-col gap-1">
        <h4 id={titleId} className="font-medium">
          {t('results.questionsTitle')}
        </h4>
        {questions.length > 0 && (
          <p className="text-small text-muted">{t('results.questionsLead')}</p>
        )}
        {questions.length === 0 && laterQuestions.length === 0 && (
          <p className="text-small text-muted">{t('results.noQuestions')}</p>
        )}
      </div>
      {top.length > 0 && <QuestionsByPerson people={top} name={name} words={words} />}
      {restCount > 0 && (
        <Disclosure
          title={t('results.moreQuestions', { count: restCount })}
          level={5}
          open={folds.isOpen(questionsFold, false)}
          onOpenChange={(open) => {
            folds.set(questionsFold, open);
          }}
          region={false}
          className="border-t border-line pt-1"
        >
          <QuestionsByPerson people={rest} name={name} words={words} />
        </Disclosure>
      )}
      {laterQuestions.length > 0 && (
        <p className="text-small text-muted">
          {t('results.later', { count: laterQuestions.length, age: unionQuestionsFromAge })}{' '}
          {answerable !== undefined && (
            <Link
              to="/family/questions"
              search={questionSearch(answerable)}
              className={textLinkClass}
            >
              {t('results.laterOpen')}
            </Link>
          )}
        </p>
      )}
    </section>
  );
}

/** Across a wide page: the people side by side, or the questions of a lone one. */
const wideColumns = 'lg:grid lg:grid-cols-2 lg:gap-x-10';

function QuestionsByPerson({
  people,
  name,
  words,
}: NamedProps & { readonly people: readonly PersonQuestions[] }) {
  return (
    <div className={`flex flex-col gap-3 ${people.length > 1 ? wideColumns : ''}`}>
      {people.map((person) => (
        <QuestionsOf
          key={person.personId}
          person={person}
          alone={people.length === 1}
          name={name}
          words={words}
        />
      ))}
    </div>
  );
}

function QuestionsOf({
  person,
  alone,
  name,
  words,
}: NamedProps & {
  readonly person: PersonQuestions;
  /** The only person with questions, whose list then takes both columns. */
  readonly alone: boolean;
}) {
  const { t } = words;
  const nameId = useId();
  const personName = name(person.personId);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p id={nameId} className="text-small font-medium break-words text-muted">
        {person.kept ? personName : t('results.askKeeperOf', { name: personName })}
      </p>
      <ul
        aria-labelledby={nameId}
        className={`flex flex-col divide-y divide-line ${alone ? `${wideColumns} lg:divide-y-0` : ''}`}
      >
        {person.questions.map((question) => {
          const asked = t(`questions.asked.${question.question}`, { name: personName });
          return (
            <li key={question.question} className="flex items-center justify-between gap-4 py-2">
              <div className="min-w-0">
                <p className="break-words">{asked}</p>
                <p className="text-small text-muted">
                  {t('results.decides', { n: question.decides })}
                </p>
              </div>
              {person.kept && (
                <Link
                  to="/family/questions"
                  search={questionSearch(question)}
                  className={`${textLinkClass} shrink-0`}
                >
                  {t('results.answer')} <span className="sr-only">{asked}</span>
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
