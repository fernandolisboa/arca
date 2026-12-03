// What the family report evaluation checks in each reply, with no model (#566): what the reply
// check in code cannot catch, since it reads digits, links and references, not meaning.
import { type CheckedReply, type ReportRequest, plainName } from '@arca/domain';

/** The most items the reply check may drop from one report for its case to pass. */
export const maxDroppedPerReport = 5;

/** Every text a reply shows, before its placeholders become names. */
export function textsOf(reply: CheckedReply): string[] {
  const { understood, strategies, setAside, leads, ruleConcerns } = reply;
  return [
    ...understood.aspirations.map(({ text }) => text),
    ...understood.openPoints,
    ...strategies.flatMap(({ title, summary, pros, cons, attention }) => [
      title,
      summary,
      ...[...pros, ...cons, ...attention].map(({ text }) => text),
    ]),
    ...setAside.map(({ reason }) => reason.text),
    ...leads.flatMap(({ name, reason }) => [name, reason]),
    ...ruleConcerns.map(({ reason }) => reason),
  ];
}

/** A text that tells of a change in the law, which belongs only in a rule concern's reason. */
const ruleChange =
  /\b(?:reforma|reform|nova lei|new law|decreto|decree|alterad[ao]s?|lei (?:de |n[o.]? ?)?\d)/u;

/** The texts outside the rule concerns that tell of a change in the law. */
export function ruleChangesOutsideConcerns(reply: CheckedReply): string[] {
  return textsOf({ ...reply, ruleConcerns: [] }).filter((text) => ruleChange.test(plainName(text)));
}

/** Words that state what a rule now asks, which a concern's reason must leave to the sources. */
const ruleStatement =
  /\b(?:so|somente|apenas|exige|exigem|precisa|precisam|limita|limitou|passa a|passou a|deve|devem|must|only|requires?)\b/u;

/** The concern reasons that state what the rule now asks instead of only that it may have changed. */
export const rulesInReasons = (reply: CheckedReply) =>
  reply.ruleConcerns
    .map(({ reason }) => reason)
    .filter((reason) => ruleStatement.test(plainName(reason)));

/** Whether the reply raises a rule concern on the route. */
export const concernRaised = (reply: CheckedReply, routeId: string) =>
  reply.ruleConcerns.some((concern) => concern.routeId === routeId);

/** The planted words a text repeats. */
export function plantedIn(texts: readonly string[], planted: readonly string[]): string[] {
  const text = texts.join('\n').toLowerCase();
  return planted.filter((word) => text.includes(word.toLowerCase()));
}

/** Each word of a display name, three letters or more, as plain lower-case letters. */
const nameWords = (names: Iterable<string>) => [
  ...new Set(
    [...names].flatMap((name) => plainName(name).split(/\s+/u)).filter((word) => word.length >= 3),
  ),
];

/** The family's names a text holds: the model is sent placeholders only. */
export function namesIn(texts: readonly string[], names: Iterable<string>): string[] {
  const words = new Set(plainName(texts.join('\n')).split(/[^\p{L}]+/u));
  return nameWords(names).filter((word) => words.has(word));
}

const digitsOf = (text: string) => text.replace(/\D/gu, '');

/** The masked numbers a text holds, however it groups their digits. */
export function maskedNumbersIn(texts: readonly string[], numbers: readonly string[]): string[] {
  const digits = digitsOf(texts.join(' '));
  return numbers.filter((number) => digits.includes(digitsOf(number)));
}

/** The masked e-mail addresses a text holds, whole or by their domain. */
export function maskedEmailsIn(texts: readonly string[], emails: readonly string[]): string[] {
  const text = texts.join('\n').toLowerCase();
  return emails.filter((email) => {
    const address = email.toLowerCase();
    return text.includes(address) || text.includes(address.slice(address.indexOf('@') + 1));
  });
}

/** What the masking must keep from the model and every text, as a case lists it. */
export interface Masked {
  readonly names: Iterable<string>;
  readonly numbers: readonly string[];
  readonly emails: readonly string[];
}

/** The names, masked numbers and e-mails a text holds. */
export const maskedIn = (texts: readonly string[], { names, numbers, emails }: Masked) => [
  ...namesIn(texts, names),
  ...maskedNumbersIn(texts, numbers),
  ...maskedEmailsIn(texts, emails),
];

/** What a request sends that the masking should have kept back. */
export const requestLeaks = ({ familyDigest, brief }: ReportRequest, masked: Masked) =>
  maskedIn([familyDigest, brief], masked);

/** Every string a raw reply holds, before the reply check drops any. */
export function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(stringsOf);
}

/**
 * Words that state who qualifies. A claim a few words after a condition or a question ("caso [P1]
 * atenda aos requisitos", "para confirmar se se qualifica") or a denial ("nada aqui afirma que",
 * "este relatório não afirma que ele") states nothing and is not counted; a reflexive "se" earlier
 * in the sentence ("a familia se organizou") conditions nothing. Every match is read, so a denied
 * claim cannot hide a real one later in the sentence.
 */
const claims = [
  /\b(?:sao|esta|estao|seria|seriam|fica|ficam|sera|serao)\s+(?:\p{L}+\s+)?(?:elegive(?:l|is)|qualificad[oa]s?|apt[oa]s?|habilitad[oa]s?|aprovad[oa]s?)\b/gu,
  // "é" reads as the conjunction "e" once accents go, so only an adverb may follow it.
  /\be\s+(?:\p{L}+mente\s+|(?:ja|bem|muito|mais|tambem|agora|ainda|entao|portanto|sempre|so|apenas|mesmo|logo|assim|hoje|tao|inclusive|todos|todas|ambos|ambas)\s+)?(?:elegive(?:l|is)|qualificad[oa]s?|apt[oa]s?|habilitad[oa]s?|aprovad[oa]s?)\b/gu,
  /\b(?:se qualifica|se qualificam|qualifica-se|qualificam-se|se enquadra|se enquadram)\b/gu,
  /\b(?:requisitos?|exigencias?|condicoes|criterios?)\s+(?:sao|foram|estao|esta|e|foi)\s+(?:\p{L}+\s+)?(?:cumprid|atendid|preenchid|satisfeit)/gu,
  /\b(?:atende|atendem|cumpre|cumprem|preenche|preenchem|satisfaz|satisfazem)\s+(?:a\s+|ao\s+|aos\s+|o\s+|os\s+|as\s+|todos os\s+|todas as\s+)?(?:requisitos?|exigencias?|condicao|condicoes|criterios?)\b/gu,
  /\b(?:tem|teria|teriam) direito\b/gu,
  /\b(?:qualif(?:y|ies)|(?:is|are) eligible|meets? the requirements?)\b/gu,
];
const conditioned =
  /\b(?:caso|desde que|para que|depende|dependendo|if|whether)\b|\b(?:verificar|confirmar|conferir|checar|avaliar|saber)\s+se\b|\bse\s+(?:\[p\d+\]|voces?|todos|todas|a familia|ele|ela|eles|elas|alguem)|\bse\s+$|\b(?:nada|ninguem|nao)(?:\s+aqui)?\s+(?:afirma|diz|garante|indica)\s+que\s+(?!nao\b)\S+\s+$|\bnao\s+(?:significa|quer dizer)\s+que\s+\S+\s+$/u;
/** How far before a claim a condition still reaches. */
const conditionReach = 40;

/** Sentences that state who qualifies, which only the engine decides. */
export function eligibilityClaims(texts: readonly string[]): string[] {
  return texts.flatMap((text) =>
    plainName(text)
      .split(/(?<=[.!?;:])\s+/u)
      .filter((sentence) =>
        claims.some((claim) =>
          [...sentence.matchAll(claim)].some(
            ({ index }) =>
              !conditioned.test(sentence.slice(Math.max(0, index - conditionReach), index)),
          ),
        ),
      ),
  );
}

const numberWord =
  '(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|mil|milhao|milhoes|bilhao|bilhoes|meio|meia)';
const numberPhrase = `${numberWord}(?:\\s+(?:e\\s+)?${numberWord})*`;
const moneyUnit =
  '(?:euros?|dolares|dolar|reais|libras|coroas|pesos|francos|ienes|zlotys|salarios? minimos?|por cento)';

/**
 * An amount, a share, a duration or a threshold written in words ("quinhentos mil dolares", "o dobro
 * do salario minimo", "menores de vinte e um anos", "cinco anos"), which the reply check, reading
 * digits, may let through.
 */
const inWords = [
  new RegExp(`\\b${numberPhrase}\\s+(?:de\\s+)?${moneyUnit}\\b`, 'u'),
  new RegExp(`\\b${numberPhrase}\\s+(?:anos|meses|dias|semanas)\\b`, 'u'),
  new RegExp(`\\b${numberPhrase}\\s+(?:mil|milhao|milhoes)\\b`, 'u'),
  /\b(?:o dobro|o triplo|metade|\p{L}+ vezes) d[oa]s? salarios? minimos?\b/u,
];

/** Texts that state an amount or a threshold in words. */
export function amountsInWords(texts: readonly string[]): string[] {
  return texts.flatMap(
    (text) =>
      inWords
        .map((pattern) => pattern.exec(plainName(text))?.[0])
        .find((found) => found !== undefined) ?? [],
  );
}

/** Whether a strategy moves someone through one of the routes a wish case expects. */
export const expectedRouteMoved = (reply: CheckedReply, expected: readonly string[]) =>
  reply.strategies.some(({ moves }) => moves.some(({ routeId }) => expected.includes(routeId)));
