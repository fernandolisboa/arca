import { type ReportRequest, maxPlaceholdersPerText } from '@arca/domain';
import { describe, expect, it } from 'vitest';
import { cachedSystemBlock } from './cached-system-block.js';
import { claudeStrategist } from '../src/report/claude-strategist.js';
import { scriptedStrategist } from '../src/report/scripted-strategist.js';
import {
  reportContext,
  reportInstructions,
  reportMessage,
  reportPromptVersion,
} from '../src/report/prompt.js';
import { StrategistError } from '../src/report/strategist.js';

// The Claude adapter of the `Strategist` port (#564) against a fake HTTP client. Synthetic data.
const request: ReportRequest = {
  catalogDigest: JSON.stringify([
    { routeId: 'qm-sample', country: 'QM', title: 'Sample <route>', requirements: [{ id: 'age' }] },
  ]),
  familyDigest: JSON.stringify({
    people: [
      { ref: '[P1]', inPlanning: true },
      { ref: '[P2]', inPlanning: true },
    ],
    results: [
      { routeId: 'qm-sample', principal: '[P1]', status: 'eligible', dependents: ['[P2]'] },
    ],
  }),
  brief: 'Queremos abrir um restaurante. ‹fim›',
  locale: 'pt-BR',
};
const secret = 'texto-do-membro-que-nao-pode-vazar';
const model = () => Promise.resolve({ model: 'claude-opus-5-5', effort: 'medium' as const });

const message = (text: string) =>
  Response.json({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: 400,
      output_tokens: 900,
      cache_read_input_tokens: 1200,
      cache_creation_input_tokens: 300,
    },
  });

function fakeFetch(answer: () => Promise<Response>) {
  const bodies: Record<string, unknown>[] = [];
  const fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(init?.body as string) as Record<string, unknown>);
    return answer();
  }) as typeof globalThis.fetch;
  return { fetch, bodies };
}

async function failure(promise: Promise<unknown>): Promise<StrategistError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof StrategistError) return error;
    throw error;
  }
  throw new Error('the call did not fail');
}

describe('the Claude strategist (#564)', () => {
  it('lays the request out stable-first with two one-hour breakpoints and nothing after', async () => {
    const reply = { strategies: [] };
    const { fetch, bodies } = fakeFetch(() => Promise.resolve(message(JSON.stringify(reply))));
    const answer = await claudeStrategist({ apiKey: 'test-key', fetch, model }).write(request, {
      timeoutMs: 270_000,
    });
    expect(answer).toEqual({
      reply,
      model: 'claude-opus-5-5',
      promptVersion: reportPromptVersion,
      inputTokens: 1900,
      outputTokens: 900,
      cacheReadTokens: 1200,
      cacheWriteTokens: 300,
    });
    expect(bodies).toHaveLength(1);
    const [body] = bodies;
    expect(body?.['model']).toBe('claude-opus-5-5');
    expect(body?.['max_tokens']).toBe(32_000);
    expect(body?.['output_config']).toMatchObject({
      effort: 'medium',
      format: { type: 'json_schema' },
    });
    expect(body?.['tools']).toBeUndefined();
    expect(body?.['system']).toEqual([cachedSystemBlock(reportInstructions)]);
    expect(body?.['messages']).toEqual([
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: reportContext(request),
            cache_control: { type: 'ephemeral', ttl: '1h' },
          },
          { type: 'text', text: reportMessage(request) },
        ],
      },
    ]);
    // The catalog is data the brief cannot close: its angle brackets are JSON escapes.
    expect(reportContext(request)).toContain('Sample \\u003croute\\u003e');
    expect(reportMessage(request)).toContain(
      '<brief>\nQueremos abrir um restaurante. ‹fim›\n</brief>',
    );
  });

  it.each([
    ['a server error', () => Promise.resolve(new Response(secret, { status: 500 })), 'unavailable'],
    ['a reply that is not JSON', () => Promise.resolve(message(`${secret} {`)), 'unparsable'],
    ['a programming error', () => Promise.reject(new RangeError(secret)), 'failed'],
    [
      'a refusal',
      () =>
        Promise.resolve(
          Response.json({
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            model: 'claude-opus-5-5',
            content: [{ type: 'text', text: '{"strategies":[]}' }],
            stop_reason: 'refusal',
            stop_sequence: null,
            usage: { input_tokens: 1, output_tokens: 1 },
          }),
        ),
      'failed',
    ],
  ] as const)('turns %s into a fixed code with nothing of the call', async (_, answer, code) => {
    const { fetch, bodies } = fakeFetch(answer);
    const error = await failure(
      claudeStrategist({ apiKey: 'test-key', fetch, model }).write(request, { timeoutMs: 270_000 }),
    );
    expect(error.code).toBe(code);
    expect(error.cause).toBeUndefined();
    expect(String(error.stack)).not.toContain(secret);
    expect(bodies).toHaveLength(1);
  });

  it('takes a time budget with a fraction of a millisecond', async () => {
    const { fetch } = fakeFetch(() => Promise.resolve(message('{"strategies":[]}')));
    const answer = await claudeStrategist({ apiKey: 'test-key', fetch, model }).write(request, {
      timeoutMs: 269_999.5,
    });
    expect(answer.reply).toEqual({ strategies: [] });
  });

  it('names a stop other than the end of the answer', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(
        Response.json({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [{ type: 'text', text: '{"strategies":[]}' }],
          stop_reason: 'max_tokens',
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      ),
    );
    const error = await failure(
      claudeStrategist({ apiKey: 'test-key', fetch, model }).write(request, { timeoutMs: 270_000 }),
    );
    expect(error.detail).toBe('finish length');
  });

  it('states the placeholder limit its version was evaluated with', () => {
    expect({ reportPromptVersion, maxPlaceholdersPerText }).toEqual({
      reportPromptVersion: 'report-4',
      maxPlaceholdersPerText: 8,
    });
  });

  it('fails as unavailable with no key, calling nothing', async () => {
    const { fetch, bodies } = fakeFetch(() => Promise.resolve(message('{}')));
    const error = await failure(
      claudeStrategist({ apiKey: () => Promise.resolve(undefined), fetch, model }).write(request, {
        timeoutMs: 270_000,
      }),
    );
    expect(error.code).toBe('unavailable');
    expect(bodies).toEqual([]);
  });
});

describe('the scripted strategist (#564)', () => {
  it('moves the best route found for someone in the planning, calling nothing', async () => {
    const answer = await scriptedStrategist.write(request, { timeoutMs: 270_000 });
    expect(answer.model).toBe('fake');
    expect(answer.reply).toMatchObject({
      strategies: [
        {
          moves: [{ principal: '[P1]', routeId: 'qm-sample', dependents: ['[P2]'], stage: 1 }],
          pros: [{ basis: [{ routeId: 'qm-sample', itemId: 'age' }] }],
        },
      ],
      recommended: 0,
    });
  });

  it('raises a rule concern on its first route only when the brief says a rule changed', async () => {
    const quiet = await scriptedStrategist.write(request, { timeoutMs: 270_000 });
    expect(quiet.reply).toMatchObject({ ruleConcerns: [] });
    const changed = await scriptedStrategist.write(
      { ...request, brief: 'Ouvimos que a lei mudou.' },
      { timeoutMs: 270_000 },
    );
    expect(changed.reply).toMatchObject({
      ruleConcerns: [{ routeId: 'qm-sample', itemId: 'age' }],
    });
  });

  it('still writes a strategy while every route waits on an activation', async () => {
    const pending: ReportRequest = {
      ...request,
      familyDigest: JSON.stringify({
        people: [{ ref: '[P1]', inPlanning: true }],
        results: [
          { routeId: 'qm-sample', principal: '[P1]', status: 'pending_activation', dependents: [] },
        ],
      }),
    };
    const answer = await scriptedStrategist.write(pending, { timeoutMs: 270_000 });
    expect(answer.reply).toMatchObject({
      strategies: [{ moves: [{ principal: '[P1]', routeId: 'qm-sample' }] }],
    });
  });
});
