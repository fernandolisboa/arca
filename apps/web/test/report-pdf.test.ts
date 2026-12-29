import { routes } from '@arca/api-contract/client';
import { createI18n } from '@arca/i18n';
import { describe, expect, it } from 'vitest';
import { durationParts } from '../src/knowledge/duration.js';
import type { DocumentWords } from '../src/knowledge/document-words.js';
import { formatAmount, formatDateValue } from '../src/questions/format.js';
import { reportPdf, withPassword } from '../src/report/pdf-definition.js';
import { people, reportDocument } from './report-document.js';

const language = 'pt-BR';
const missing: string[] = [];
const i18n = await createI18n({ onMissingKey: (key) => missing.push(key) });
const list = (items: readonly string[]) =>
  new Intl.ListFormat(language, { type: 'conjunction' }).format(items);
const regions = new Intl.DisplayNames([language], { type: 'region', fallback: 'code' });
const t = i18n.t.bind(i18n) as DocumentWords['t'];
const words: DocumentWords = {
  t,
  language,
  list,
  country: (code) => regions.of(code) ?? code,
  date: (value) => formatDateValue(value, language),
  money: (amount, currency) => formatAmount({ amount, currency }, language),
  duration: (value) => {
    const parts = durationParts(value);
    if (parts === null) return value;
    return list(parts.map(({ unit, count }) => t(`knowledge.duration.${unit}`, { n: count })));
  },
};

const parse = (value: unknown) =>
  routes.getFamilyReport.response.schema.shape.document.parse(value);
const document = parse(reportDocument);

/** Every node of a definition, depth first, for checks that hold wherever a node sits. */
function nodes(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (value === null || typeof value !== 'object') return [value];
  return [value, ...Object.values(value).flatMap(nodes)];
}

/** The definition's visible text, as one string per text node. */
function texts(value: unknown): string[] {
  return nodes(value).flatMap((node) =>
    node !== null && typeof node === 'object' && 'text' in node && typeof node.text === 'string'
      ? [node.text]
      : [],
  );
}

/** Every link the definition holds. */
function links(definition: unknown): Set<unknown> {
  return new Set(
    nodes(definition).flatMap((node) =>
      node !== null && typeof node === 'object' && 'link' in node ? [node.link] : [],
    ),
  );
}

const source = reportDocument.strategies[0]?.moves[0]?.result.requirements[0]?.sources[0];

describe('the family report as a PDF definition', () => {
  const definition = reportPdf(document, words);

  it('opens with the recommended strategy, the date and the flagged routes', () => {
    const shown = texts(definition.content);
    expect(shown.slice(0, 2)).toEqual([
      'RELATÓRIO DA FAMÍLIA · 3 DE DEZEMBRO DE 2026',
      'Todos juntos com Ana',
    ]);
    expect(shown).toContain('Rotas apontadas: Rota A (Portugal).');
  });

  it('writes every strategy with its moves, statuses, fees, timings and arguments', () => {
    const shown = texts(definition.content);
    const recommendedAt = shown.indexOf('RECOMENDADA');
    const alternativeAt = shown.indexOf('ALTERNATIVA');
    expect(recommendedAt).toBeGreaterThan(0);
    expect(alternativeAt).toBeGreaterThan(recommendedAt);
    expect(shown).toEqual(
      expect.arrayContaining([
        'Rota pt-a (Portugal)',
        'Elegível',
        'Etapa 1 · Ana leva Bruno',
        'Esta rota não leva Caio.',
        'A renda já atende.',
        'Regra: Renda mínima',
        `Taxa do pedido: ${words.money('100', 'EUR')}`,
        '2 meses a 4 meses',
        'A família fica separada.',
        'Leitura do Arca',
      ]),
    );
  });

  it('says a duration with equal ends once', () => {
    const [alternative, recommended] = reportDocument.strategies;
    const same = parse({
      ...reportDocument,
      strategies: [alternative, recommended].map((strategy) => ({
        ...strategy,
        moves: strategy?.moves.map((move) => ({
          ...move,
          result: {
            ...move.result,
            durations: move.result.durations.map((item) => ({ ...item, min: 'P2Y', max: 'P2Y' })),
          },
        })),
      })),
    });
    const shown = texts(reportPdf(same, words).content);
    expect(shown).toContain('2 anos');
    expect(shown).not.toContain('2 anos a 2 anos');
  });

  it('writes sources out with their verification dates, linking only to the stored URLs', () => {
    const shown = texts(definition.content);
    expect(shown).toContain(
      'Fonte: Visa page · https://gov.example/visa · conferida em 20 de novembro de 2026',
    );
    expect(links(definition)).toEqual(new Set(['https://gov.example/visa']));
  });

  it('keeps leads unverified and next steps as text, with no image or remote file', () => {
    const shown = texts(definition.content);
    expect(shown).toEqual(
      expect.arrayContaining(['Visto de exemplo', 'Não conferido', 'Documentos de Rota pt-a']),
    );
    const kinds = nodes(definition).flatMap((node) =>
      node !== null && typeof node === 'object' ? Object.keys(node) : [],
    );
    expect(kinds).not.toContain('image');
    expect(kinds).not.toContain('svg');
    expect(definition.images).toBeUndefined();
    expect(missing).toEqual([]);
  });

  it('keeps a model text as plain text, even one that reads as markup', () => {
    const written = 'Veja <b>isto</b> {name} [link](https://evil.example)';
    const tampered = parse({
      ...reportDocument,
      understood: { ...reportDocument.understood, openPoints: [written] },
    });
    expect(texts(reportPdf(tampered, words).content)).toContain(written);
  });

  it('writes the set-aside routes, the other next steps and the page notice', () => {
    const [alternative, recommended] = reportDocument.strategies;
    if (alternative === undefined || recommended === undefined) throw new Error('Two strategies');
    const [firstMove, ...otherMoves] = recommended.moves;
    if (firstMove === undefined) throw new Error('A move');
    const fuller = parse({
      ...reportDocument,
      strategies: [
        alternative,
        {
          ...recommended,
          moves: [
            { ...firstMove, principalGoesFrom: 1, result: { ...firstMove.result, stale: true } },
            ...otherMoves,
          ],
        },
      ],
      setAside: [
        {
          routeId: 'pt-c',
          route: { title: 'Rota C', original: null, country: 'PT' },
          reason: { text: 'Pede um investimento alto.', basis: [] },
          results: [
            {
              principalId: people.bruno,
              status: 'not_eligible',
              failed: [
                {
                  id: 'capital',
                  title: 'Capital mínimo',
                  original: null,
                  sources: [{ ...source, url: 'https://gov.example/capital' }],
                },
              ],
            },
          ],
        },
      ],
      nextSteps: {
        ...reportDocument.nextSteps,
        questions: [{ personId: people.caio, question: 'workPeriods', decides: 1, kept: false }],
        recognitionTracks: [{ trackId: 'doctor-pt', personIds: [people.ana] }],
      },
    });
    const filed = reportPdf(fuller, words, 'Este relatório está desatualizado.');
    const shown = texts(filed.content);
    expect(shown[2]).toBe('Este relatório está desatualizado.');
    expect(shown).toEqual(
      expect.arrayContaining([
        'Rota C (Portugal)',
        'Pede um investimento alto.',
        'Capital mínimo',
        'Fonte: Visa page · https://gov.example/capital · conferida em 20 de novembro de 2026',
        'Uma fonte desta rota passou do prazo de conferência.',
        'Revalidação profissional',
        'Para exercer a profissão lá fora: Ana.',
      ]),
    );
    expect(shown.some((line) => line.includes('Caio') && line !== 'Ana, Bruno e Caio')).toBe(true);
    expect(links(filed)).toEqual(
      new Set(['https://gov.example/visa', 'https://gov.example/capital']),
    );
    expect(missing).toEqual([]);
  });

  it('keeps case data out of the file information, which the file ID hashes in clear', () => {
    expect(definition.info).toEqual({ title: 'Relatório da família', creator: 'Arca' });
  });

  it('is the same definition for the same document', () => {
    expect(JSON.stringify(reportPdf(document, words))).toEqual(JSON.stringify(definition));
  });
});

describe('a password on the file', () => {
  const definition = reportPdf(document, words);

  it('leaves the file open with no password', () => {
    expect(withPassword(definition, '')).toBe(definition);
  });

  it('encrypts with AES-256 when the reader sets one', () => {
    const locked = withPassword(definition, 'synthetic-pass');
    expect(locked.userPassword).toBe('synthetic-pass');
    expect(locked.version).toBe('1.7ext3');
    expect(locked.content).toBe(definition.content);
  });
});
