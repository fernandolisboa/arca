import { scriptedCheckerModel } from '@arca/domain';
import { reportPromptVersion } from './prompt.js';
import type { Strategist } from './strategist.js';

interface DigestPerson {
  readonly ref: string;
  readonly inPlanning: boolean;
}

interface DigestResult {
  readonly routeId: string;
  readonly principal: string;
  readonly status: string;
  readonly dependents: readonly string[];
}

interface DigestRoute {
  readonly routeId: string;
  readonly requirements: readonly { readonly id: string }[];
}

/** The statuses the scripted writer proposes a move on, best first. */
const preferred = ['eligible', 'needs_assessment', 'missing_information', 'not_eligible'];

/**
 * A scripted report writer for a development server that asks for it, such as the e2e build: up to
 * two strategies, each one move of the best route the engine found for a member in the planning,
 * taking the people it covers; one aspiration when the brief says anything. It reads only the
 * request and calls nothing, and its fixed texts state no figure, so the reply passes the check.
 */
export const scriptedStrategist: Strategist = {
  write(request) {
    const people = JSON.parse(request.familyDigest) as {
      readonly people: readonly DigestPerson[];
      readonly results: readonly DigestResult[];
    };
    const routes = JSON.parse(request.catalogDigest) as readonly DigestRoute[];
    const planning = new Set(people.people.filter((each) => each.inPlanning).map(({ ref }) => ref));
    const candidates = people.results
      .filter(({ principal, status }) => planning.has(principal) && preferred.includes(status))
      .toSorted((a, b) => preferred.indexOf(a.status) - preferred.indexOf(b.status));
    const chosen = candidates.filter(
      (result, index) =>
        candidates.findIndex(({ routeId }) => routeId === result.routeId) === index,
    );
    const [first] = people.people;
    const wishes = request.brief.trim() !== '' && first !== undefined;
    return Promise.resolve({
      reply: {
        understood: {
          aspirations: wishes
            ? [{ text: 'A família quer se mudar junta.', kind: 'goal', people: [first.ref] }]
            : [],
          openPoints: [],
        },
        strategies: chosen.slice(0, 2).map((result) => {
          const item = routes.find(({ routeId }) => routeId === result.routeId)?.requirements[0];
          return {
            title: `${result.principal} vai primeiro`,
            summary: `${result.principal} leva quem a rota cobre.`,
            moves: [
              {
                principal: result.principal,
                routeId: result.routeId,
                dependents: result.dependents,
                stage: 1,
              },
            ],
            pros: [
              {
                text: 'Leva a família junto.',
                ...(item === undefined
                  ? {}
                  : { basis: [{ routeId: result.routeId, itemId: item.id }] }),
              },
            ],
            cons: [],
            attention: [{ text: 'Confira os requisitos ainda sem resposta.' }],
            serves: wishes ? [0] : [],
          };
        }),
        recommended: 0,
        setAside: [],
        leads: [],
      },
      model: scriptedCheckerModel,
      promptVersion: reportPromptVersion,
    });
  },
};
