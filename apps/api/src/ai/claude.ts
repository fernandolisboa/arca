import { type AnthropicLanguageModelOptions, createAnthropic } from '@ai-sdk/anthropic';
import {
  APICallError,
  type JSONSchema7,
  type LanguageModelMiddleware,
  type LanguageModelUsage,
  Output,
  type ProviderMetadata,
  StreamProviderError,
  type ModelMessage,
  type SystemModelMessage,
  generateText,
  jsonSchema,
  streamText,
  wrapLanguageModel,
} from 'ai';

/** Pinned in code: the provider would otherwise take `ANTHROPIC_BASE_URL` from the environment. */
export const anthropicBaseUrl = 'https://api.anthropic.com/v1';

/** One request that spends no tokens and proves the key works: listing one model. */
export const anthropicKeyProbe = (key: string): [string, RequestInit] => [
  `${anthropicBaseUrl}/models?limit=1`,
  { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } },
];

/** The key itself, or where each call reads it: settings, then the variable (ADR-0031). */
export type ClaudeKey = string | (() => Promise<string | undefined>);

export interface ClaudeSettings {
  readonly apiKey: ClaudeKey;
  /** For tests: the HTTP client the provider calls. */
  readonly fetch?: typeof globalThis.fetch;
}

type CacheLifetime = '5m' | '1h';

/** One structured-output call: no tools, one schema, a token cap and a timeout. */
export interface StructuredCall {
  readonly model: string;
  readonly instructions: string;
  readonly prompt: string;
  readonly schema: JSONSchema7;
  readonly schemaName: string;
  readonly maxOutputTokens: number;
  readonly timeoutMs: number;
  readonly anthropic?: Pick<AnthropicLanguageModelOptions, 'effort' | 'thinking'>;
  /**
   * Data every call of one subject shares, such as a route's current version (ADR-0031) or the
   * public catalog digest (#564): sent as the user turn's first block, never as instructions, and
   * closed by a second cache breakpoint so a later call reads it from the cache.
   */
  readonly context?: string;
  /**
   * The cache lifetime of both breakpoints: an hour by default, so calls across requests share
   * them; five minutes where the cache serves one request only, as an update request's (ADR-0031).
   */
  readonly cacheLifetime?: CacheLifetime;
  /**
   * Anthropic's web search and fetch server tools, limited to these hosts and their subdomains:
   * the versions without dynamic filtering, so no code runs in Anthropic's sandbox (ADR-0031).
   */
  readonly web?: {
    readonly allowedDomains: readonly string[];
    readonly maxSearches: number;
    readonly maxFetches: number;
    /** The most content one fetched page adds to the context, in tokens. */
    readonly maxFetchTokens: number;
  };
}

export interface StructuredReply {
  /** Untrusted: the caller parses it against its own schema. */
  readonly output: unknown;
  /** Every input token: read from the prompt cache, written to it, or neither. */
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  /** Input tokens read from the prompt cache, at a fraction of the input price. */
  readonly cacheReadTokens?: number;
  /** Input tokens written to the prompt cache, at a premium over the input price. */
  readonly cacheWriteTokens?: number;
  /** Web searches the server tool ran, which are billed apart from tokens. */
  readonly webSearches?: number;
}

export type ClaudeFailure = 'timeout' | 'unavailable' | 'unparsable' | 'failed';

/**
 * Carries a fixed kind and nothing of the request or the reply. `detail` names what failed, for
 * an evaluation's report: the SDK error's class name or the reason the model stopped, never a
 * message.
 */
export class ClaudeCallError extends Error {
  override name = 'ClaudeCallError';
  readonly kind: ClaudeFailure;
  readonly detail: string | undefined;
  constructor(kind: ClaudeFailure, detail?: string) {
    super(kind);
    this.kind = kind;
    this.detail = detail;
  }
}

/** An error's class name when it is a plain identifier, so no message can ride along. */
function detailOf(error: unknown): string | undefined {
  if (error instanceof ClaudeCallError) return error.detail;
  const name = error instanceof Error ? error.name : undefined;
  return name !== undefined && /^[A-Za-z_]{1,64}$/u.test(name) ? name : undefined;
}

const parsedByTheApi = new Set(['AI_JSONParseError', 'AI_TypeValidationError']);

/**
 * The SDK's own errors carry the request body or the model's reply, so none of them leaves this
 * file: each becomes a fixed kind, with no message and no cause.
 */
function failureOf(error: unknown): ClaudeFailure {
  if (error instanceof ClaudeCallError) return error.kind;
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
    return 'timeout';
  }
  if (APICallError.isInstance(error) || StreamProviderError.isInstance(error)) return 'unavailable';
  if (
    error instanceof Error &&
    (parsedByTheApi.has(error.name) || /NoObject|NoContent/.test(error.name))
  ) {
    return 'unparsable';
  }
  return 'failed';
}

/**
 * A reply the model did not finish by itself is never read as its answer: a refusal or a cut-off
 * reply may still hold text that parses.
 */
function refuseUnfinished(finishReason: string, rawFinishReason: string | undefined): void {
  // The model never matched the schema: asking again can work, as with a reply that does not parse.
  if (rawFinishReason === 'schema_enforcement_failed') throw new ClaudeCallError('unparsable');
  // The SDK reports a turn paused mid-search as stopped.
  if (finishReason !== 'stop' || rawFinishReason === 'pause_turn') {
    throw new ClaudeCallError(
      'failed',
      /^[a-z-]{1,32}$/u.test(finishReason) ? `finish ${finishReason}` : undefined,
    );
  }
}

/**
 * The instructions as the request's cached prefix. They are the only bytes two calls of one kind
 * share: what follows is a different rule, page or description each time, so the one breakpoint
 * sits here and nothing volatile may come before it. One hour, not the default five minutes: a
 * person reviewing rules calls minutes apart, and the write premium on a prefix this small is
 * a fraction of a cent. Instructions under the model's minimum cacheable length are sent uncached,
 * with no error.
 */
function cachedInstructions(instructions: string, ttl: CacheLifetime): SystemModelMessage {
  return {
    role: 'system',
    content: instructions,
    providerOptions: { anthropic: { cacheControl: cacheControl(ttl) } },
  };
}

/** A breakpoint of the given lifetime; five minutes is the API's default, so it goes unnamed. */
const cacheControl = (ttl: CacheLifetime) =>
  ttl === '1h' ? { type: 'ephemeral' as const, ttl } : { type: 'ephemeral' as const };

/**
 * The call's data and its question as one user turn, the data first and closed by the second
 * cache breakpoint (ADR-0031): data, never system instructions, so nothing in it speaks with the
 * instructions' authority. What follows the breakpoint is never marked.
 */
function dataTurn(context: string, prompt: string, ttl: CacheLifetime): ModelMessage[] {
  return [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: context,
          providerOptions: { anthropic: { cacheControl: cacheControl(ttl) } },
        },
        { type: 'text', text: prompt },
      ],
    },
  ];
}

/**
 * Reads the answer from the reply's last text block: with server tools, Claude may write text or a
 * draft of the JSON before a search, and the SDK would otherwise join every block
 * (https://platform.claude.com/docs/en/build-with-claude/structured-outputs/later-models).
 */
const answerInLastText: LanguageModelMiddleware = {
  specificationVersion: 'v4',
  wrapGenerate: async ({ doGenerate }) => {
    const result = await doGenerate();
    const last = result.content.findLast((part) => part.type === 'text');
    return last === undefined ? result : { ...result, structuredOutputText: last.text };
  },
};

/** The web searches the provider reports in its raw usage, if it reports them. */
function webSearchesOf(metadata: ProviderMetadata | undefined): number | undefined {
  const usage = metadata?.['anthropic']?.['usage'];
  const tools = isRecord(usage) ? usage['server_tool_use'] : undefined;
  const count = isRecord(tools) ? tools['web_search_requests'] : undefined;
  return typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The reply with its usage; a count the provider left out stays out. */
function replyOf(
  output: unknown,
  usage: LanguageModelUsage,
  metadata?: ProviderMetadata,
): StructuredReply {
  const { inputTokens, outputTokens, inputTokenDetails } = usage;
  const { cacheReadTokens, cacheWriteTokens } = inputTokenDetails;
  const webSearches = webSearchesOf(metadata);
  return {
    output,
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(cacheReadTokens === undefined ? {} : { cacheReadTokens }),
    ...(cacheWriteTokens === undefined ? {} : { cacheWriteTokens }),
    ...(webSearches === undefined ? {} : { webSearches }),
  };
}

/**
 * Claude behind one call shape (ADR-0004): the host pinned, telemetry off, no retry inside the
 * SDK, the instructions as the cached prefix, and every failure a `ClaudeCallError` with a fixed
 * kind. A streamed call sends the same request as a plain one, so both share one cached prefix.
 */
export function claudeClient({ apiKey, fetch }: ClaudeSettings) {
  const provider = (key: string) =>
    createAnthropic({
      apiKey: key,
      baseURL: anthropicBaseUrl,
      ...(fetch === undefined ? {} : { fetch }),
    });
  const fixed = typeof apiKey === 'string' ? provider(apiKey) : undefined;
  /** No key to call with is a provider that cannot be reached. */
  const anthropic = async () => {
    if (fixed !== undefined) return fixed;
    const key = typeof apiKey === 'string' ? apiKey : await apiKey();
    if (key === undefined) throw new ClaudeCallError('unavailable');
    return provider(key);
  };
  const request = async (call: StructuredCall) => {
    // An empty list would leave the web tools with no domain limit at all.
    if (call.web?.allowedDomains.length === 0) throw new ClaudeCallError('failed');
    const provider = await anthropic();
    const ttl = call.cacheLifetime ?? '1h';
    return {
      model: wrapLanguageModel({ model: provider(call.model), middleware: answerInLastText }),
      instructions: cachedInstructions(call.instructions, ttl),
      ...(call.web === undefined
        ? {}
        : {
            tools: {
              web_search: provider.tools.webSearch_20250305({
                maxUses: call.web.maxSearches,
                allowedDomains: [...call.web.allowedDomains],
              }),
              web_fetch: provider.tools.webFetch_20250910({
                maxUses: call.web.maxFetches,
                maxContentTokens: call.web.maxFetchTokens,
                allowedDomains: [...call.web.allowedDomains],
              }),
            },
          }),
      ...(call.context === undefined
        ? { prompt: call.prompt }
        : { messages: dataTurn(call.context, call.prompt, ttl) }),
      output: Output.object({ schema: jsonSchema(call.schema), name: call.schemaName }),
      maxOutputTokens: call.maxOutputTokens,
      ...(call.anthropic === undefined ? {} : { providerOptions: { anthropic: call.anthropic } }),
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(Math.floor(call.timeoutMs)),
      telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
    };
  };
  return {
    async object(call: StructuredCall): Promise<StructuredReply> {
      try {
        const result = await generateText(await request(call));
        refuseUnfinished(result.finishReason, result.rawFinishReason);
        return replyOf(result.output, result.usage, result.finalStep.providerMetadata);
      } catch (error) {
        throw new ClaudeCallError(failureOf(error), detailOf(error));
      }
    },

    /**
     * The same call, streamed: `onPartial` sees the output as it grows, each value untrusted and
     * possibly cut mid-entry, and the reply is the complete output, parsed as `object` parses it.
     * The SDK reports a failure mid-stream to `onError`, never to the console, and that failure
     * is the one classified.
     */
    async objectStream(
      call: StructuredCall,
      onPartial: (partial: unknown) => void,
    ): Promise<StructuredReply> {
      let streamFailure: unknown;
      try {
        const result = streamText({
          ...(await request(call)),
          onError: ({ error }) => {
            streamFailure ??= error;
          },
        });
        for await (const partial of result.partialOutputStream) onPartial(partial);
        refuseUnfinished(await result.finishReason, await result.rawFinishReason);
        const [output, usage] = await Promise.all([result.output, result.usage]);
        return replyOf(output, usage);
      } catch (error) {
        throw new ClaudeCallError(
          failureOf(streamFailure ?? error),
          detailOf(streamFailure ?? error),
        );
      }
    },
  };
}
