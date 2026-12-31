import { routes } from '@arca/api-contract/client';
import { Button } from '@arca/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { answerCacher, requireAccount, trackAccount } from '../account-generation.js';
import { api, familyPlanQuery } from '../api.js';
import { textLinkClass } from '../forms/text-link.js';
import type { KnowledgeWords } from '../knowledge/words.js';
import { failureOf, reach } from '../requests.js';
import { writtenMoves } from '../plan/moves.js';
import type { Strategy } from './shape.js';

function adoptFailure(error: Error) {
  return failureOf<'changed' | 'invalid' | 'limited'>(error, {
    codes: { plan_changed: 'changed' },
    statuses: { 400: 'invalid', 409: 'invalid', 429: 'limited' },
  });
}

type AdoptPhase = 'idle' | 'confirm' | 'done';

/**
 * Puts a strategy in the family plan through the plan's own write, with its revision check: a
 * plan that already has moves is replaced only after the author confirms, and a plan another
 * member changed meanwhile is read again before asking once more.
 */
export function AdoptStrategy({
  strategy,
  words,
}: {
  readonly strategy: Strategy;
  readonly words: KnowledgeWords;
}) {
  const { t } = words;
  const queryClient = useQueryClient();
  const [step, setStep] = useState<AdoptPhase>('idle');
  // The plan the author was asked about: a replace writes over exactly that revision.
  const [asked, setAsked] = useState<{ readonly revision: string; readonly moves: number }>();
  const write = useMutation({
    mutationFn: async (confirmed: { readonly revision: string } | null) => {
      const stays = trackAccount();
      const cacheAnswer = answerCacher(queryClient);
      let revision = confirmed?.revision;
      if (revision === undefined) {
        const plan = await reach(queryClient.query({ ...familyPlanQuery, staleTime: 0 }));
        if (plan.moves.length > 0) return { revision: plan.revision, moves: plan.moves.length };
        revision = plan.revision;
      }
      requireAccount(stays);
      const answer = await reach(
        api.call(routes.writeFamilyPlan, { revision, moves: writtenMoves(strategy.moves) }),
      );
      cacheAnswer(familyPlanQuery, answer);
      return null;
    },
    onSuccess: (asking) => {
      setAsked(asking ?? undefined);
      setStep(asking === null ? 'done' : 'confirm');
    },
    onError: (error) => {
      if (adoptFailure(error) === 'changed') {
        void queryClient.invalidateQueries({ queryKey: familyPlanQuery.queryKey });
        setAsked(undefined);
        setStep('idle');
      }
    },
  });
  const failure = write.error === null ? undefined : adoptFailure(write.error);
  if (step === 'done') {
    return (
      <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small">
        <span>{t('reports.adopt.done')}</span>
        <Link to="/family/plan" className={textLinkClass}>
          {t('reports.adopt.open')}
        </Link>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {step === 'confirm' ? (
        <div
          role="group"
          aria-label={t('reports.adopt.confirmLabel')}
          className="flex flex-col gap-2"
        >
          <p className="text-small">{t('reports.adopt.replace', { n: asked?.moves ?? 0 })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={write.isPending}
              onClick={() => {
                if (asked !== undefined) write.mutate({ revision: asked.revision });
              }}
            >
              {t('reports.adopt.replaceAction')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                write.reset();
                setStep('idle');
              }}
            >
              {t('reports.adopt.keep')}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          disabled={write.isPending}
          onClick={() => {
            write.mutate(null);
          }}
        >
          {t('reports.adopt.action')}
        </Button>
      )}
      {failure !== undefined && (
        <p role="alert" className="text-small text-danger-ink">
          {t('reports.adopt.failure', { reason: failure })}
        </p>
      )}
    </div>
  );
}
