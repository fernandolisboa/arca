import { describe, expect, it } from 'vitest';
import { ClaudeCallError, claudeClient, type StructuredCall } from '../src/ai/claude.js';

// The Claude client with a key read on every call, as settings serve it (ADR-0031). Synthetic keys.
const call: StructuredCall = {
  model: 'claude-sonnet-5-6',
  instructions: 'Answer.',
  prompt: 'Synthetic.',
  schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
  schemaName: 'answer',
  maxOutputTokens: 100,
  timeoutMs: 5_000,
};

const answer = { type: 'text', text: '{"ok":true}' };

const reply = (stopReason = 'end_turn', content: object[] = [answer]) =>
  Response.json({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: call.model,
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 },
  });

function recording() {
  const keys: (string | null)[] = [];
  const fetch = ((_: string | URL | Request, init?: RequestInit) => {
    keys.push(new Headers(init?.headers).get('x-api-key'));
    return Promise.resolve(reply());
  }) as typeof globalThis.fetch;
  return { fetch, keys };
}

async function kindOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ClaudeCallError) return { kind: error.kind, message: error.message };
    throw error;
  }
  throw new Error('the call did not fail');
}

describe('a Claude key read on every call (ADR-0031)', () => {
  it('reads the key afresh for each call, so a stored key takes effect at once', async () => {
    const { fetch, keys } = recording();
    const first = `sk-ant-api03-${'first'.repeat(5)}`;
    let current = first;
    const client = claudeClient({ apiKey: () => Promise.resolve(current), fetch });
    await client.object(call);
    current = `sk-ant-api03-${'second'.repeat(5)}`;
    await client.objectStream(call, () => undefined).catch(() => undefined);
    expect(keys[0]).toBe(first);
    expect(keys[1]).toBe(current);
  });

  it('fails as unavailable, sending nothing, when there is no key', async () => {
    const { fetch, keys } = recording();
    const client = claudeClient({ apiKey: () => Promise.resolve(undefined), fetch });
    expect(await kindOf(client.object(call))).toEqual({
      kind: 'unavailable',
      message: 'unavailable',
    });
    expect(await kindOf(client.objectStream(call, () => undefined))).toEqual({
      kind: 'unavailable',
      message: 'unavailable',
    });
    expect(keys).toEqual([]);
  });

  it("fails with a fixed kind, dropping the source's error, when the key cannot be read", async () => {
    const { fetch } = recording();
    const client = claudeClient({
      apiKey: () => Promise.reject(new Error('connection to a database refused: secret detail')),
      fetch,
    });
    expect(await kindOf(client.object(call))).toEqual({ kind: 'failed', message: 'failed' });
  });
});

describe('a reply Claude did not finish', () => {
  it.each(['refusal', 'max_tokens', 'pause_turn'])(
    'fails as a fixed kind on %s, though its text parses',
    async (stopReason) => {
      const fetch = (() => Promise.resolve(reply(stopReason))) as typeof globalThis.fetch;
      const client = claudeClient({ apiKey: () => Promise.resolve('synthetic'), fetch });
      expect(await kindOf(client.object(call))).toEqual({ kind: 'failed', message: 'failed' });
    },
  );

  it('counts as unparsable, so a caller may ask again, when it never matched the schema', async () => {
    const fetch = (() =>
      Promise.resolve(reply('schema_enforcement_failed'))) as typeof globalThis.fetch;
    const client = claudeClient({ apiKey: 'synthetic', fetch });
    expect(await kindOf(client.object(call))).toEqual({
      kind: 'unparsable',
      message: 'unparsable',
    });
  });
});

describe('a reply with text around a web search', () => {
  const search = [
    { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'x' } },
    { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [] },
  ];
  const web = {
    allowedDomains: ['gov.example'],
    maxSearches: 1,
    maxFetches: 1,
    maxFetchTokens: 1_000,
  };
  const objectOf = (content: object[]) => {
    const fetch = (() => Promise.resolve(reply('end_turn', content))) as typeof globalThis.fetch;
    return claudeClient({ apiKey: 'synthetic', fetch }).object({ ...call, web });
  };

  it.each(['Let me look that up.', '{"ok":', '{"ok":false}'])(
    'reads the answer from the last text block, not from %s before the search',
    async (before) => {
      const { output } = await objectOf([{ type: 'text', text: before }, ...search, answer]);
      expect(output).toEqual({ ok: true });
    },
  );

  it('is unparsable when the last text block is not the answer', async () => {
    expect(await kindOf(objectOf([answer, ...search, { type: 'text', text: 'Done.' }]))).toEqual({
      kind: 'unparsable',
      message: 'unparsable',
    });
  });
});
