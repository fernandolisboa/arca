import { type CaseEvaluations, unionQuestionsFromAge } from '@arca/api-contract/client';
import { Disclosure, cardClass } from '@arca/ui';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { textLinkClass } from '../forms/text-link.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { type DecisiveQuestion, type PersonQuestions, questionGroups } from './questions.js';

interface NamedProps {
  readonly name: (id: string) => string;
  readonly words: KnowledgeWords;
}

/** Opens the question itself, for its person, with the way back to the routes. */
const questionSearch = ({ personId, question }: DecisiveQuestion) =>
  ({ person: personId, question, from: 'routes' }) as const;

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
      {top.length > 0 && <People people={top} name={name} words={words} />}
      {restCount > 0 && (
        <Disclosure
          title={t('results.moreQuestions', { count: restCount })}
          level={5}
          defaultOpen={false}
          region={false}
          className="border-t border-line pt-1"
        >
          <People people={rest} name={name} words={words} />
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

function People({
  people,
  name,
  words,
}: NamedProps & { readonly people: readonly PersonQuestions[] }) {
  return (
    <div className="grid gap-x-8 gap-y-4 xl:grid-cols-2">
      {people.map((person) => (
        <Person key={person.personId} person={person} name={name} words={words} />
      ))}
    </div>
  );
}

function Person({ person, name, words }: NamedProps & { readonly person: PersonQuestions }) {
  const { t } = words;
  const nameId = useId();
  const personName = name(person.personId);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p id={nameId} className="text-small font-medium break-words text-muted">
        {person.kept ? personName : t('results.askKeeperOf', { name: personName })}
      </p>
      <ul aria-labelledby={nameId} className="flex flex-col divide-y divide-line">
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
              {question.kept && (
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
