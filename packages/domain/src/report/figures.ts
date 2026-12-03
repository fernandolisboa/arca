import {
  canonicalNumber,
  figurePieces,
  figureTokens,
  numbersIn,
  readToken,
} from '../quote-check/values.js';

/**
 * A visa code such as `D2`, `EB-5` or `H-1B`: one or two capitals, one or two digits, a capital
 * after; short enough that no amount ("EUR500000") passes as one. Its digits state no number.
 */
export const visaCode = /(?<![\p{L}\p{N}])\p{Lu}{1,2}-?\p{N}{1,2}\p{Lu}?(?![\p{L}\p{N}])/gu;

/**
 * How the report check reads the figures a model writes (CLAUDE.md rule 3): each figure once, in
 * the report's locale, so "10.000" in Portuguese is ten thousand and never also ten; a figure
 * before a scale word only as the scaled amount; and a number written in words before a unit or
 * a scale word, which no input states as such, is never taken for a stated one.
 */

const scales: readonly [RegExp, number][] = [
  [/^[\s\u00a0]*(?:mil|thousand|k)(?![\p{L}\p{N}])/iu, 3],
  [/^[\s\u00a0]*(?:milh(?:ão|ões|ao|oes)|millions?|mi)(?![\p{L}\p{N}])/iu, 6],
  [/^[\s\u00a0]*(?:bilh(?:ão|ões|ao|oes)|billions?|bi)(?![\p{L}\p{N}])/iu, 9],
];

const scaleAfter = (text: string, end: number): number | undefined =>
  scales.find(([word]) => word.test(text.slice(end, end + 16)))?.[1];

/** A canonical decimal times ten to the `zeros`, moved as text so nothing rounds it. */
function shifted(decimal: string, zeros: number): string {
  const [whole = '', fraction = ''] = decimal.split('.');
  const padded = fraction.padEnd(zeros, '0');
  return canonicalNumber(`${whole}${padded.slice(0, zeros)}.${padded.slice(zeros)}`);
}

/**
 * Every figure a text scales with a word after it, as the amount it stands for, read every way
 * `numbersIn` reads it: the input side, where "30 mil" in the member's text states 30000.
 */
export function scaledReadings(text: string): string[] {
  return figureTokens(text).flatMap(({ token, end }) => {
    const zeros = scaleAfter(text, end);
    return zeros === undefined ? [] : [...numbersIn(token)].map((read) => shifted(read, zeros));
  });
}

/** The decimal mark of a locale: a dot in English, a comma in the languages Arca writes else. */
export const decimalMark = (locale: string): '.' | ',' =>
  locale.toLowerCase().startsWith('en') ? '.' : ',';

/** A figure as the locale writes it, or its space-separated pieces each so; undefined if neither. */
function localeReadings(token: string, mark: '.' | ','): string[] | undefined {
  const read = (piece: string) => readToken(piece, mark) ?? readToken(piece, undefined);
  const whole = read(token);
  if (whole !== undefined) return [whole];
  const pieces = figurePieces(token).map(read);
  return pieces.every((piece) => piece !== undefined) ? pieces : undefined;
}

const numberWords = [
  'um',
  'uma',
  'dois',
  'duas',
  'três',
  'tres',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
  'dez',
  'onze',
  'doze',
  'treze',
  'catorze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezasseis',
  'dezessete',
  'dezassete',
  'dezoito',
  'dezenove',
  'dezanove',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
  'cem',
  'cento',
  'duzentos',
  'duzentas',
  'trezentos',
  'trezentas',
  'quatrocentos',
  'quatrocentas',
  'quinhentos',
  'quinhentas',
  'seiscentos',
  'seiscentas',
  'setecentos',
  'setecentas',
  'oitocentos',
  'oitocentas',
  'novecentos',
  'novecentas',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
  'hundred',
];

const units = [
  'anos?',
  'meses',
  'mês',
  'mes',
  'dias?',
  'semanas?',
  'horas?',
  'euros?',
  'dólar(?:es)?',
  'dolar(?:es)?',
  'usd',
  'eur',
  'brl',
  'gbp',
  'aud',
  'jpy',
  'ars',
  'clp',
  'uyu',
  'pyg',
  'dkk',
  'czk',
  'isk',
  'gel',
  'ils',
  'dúzias?',
  'duzias?',
  'reais',
  'real',
  'libras?',
  'ienes',
  'pesos?',
  'por cento',
  'pontos?',
  'salários?',
  'vezes',
  'mil',
  'milh(?:ão|ões|ao|oes)',
  'bilh(?:ão|ões|ao|oes)',
  'years?',
  'months?',
  'days?',
  'weeks?',
  'hours?',
  'dollars?',
  'pounds?',
  'percent',
  'per cent',
  '%',
  'dozens?',
  'points?',
  'wages?',
  'salar(?:y|ies)',
  'times',
  'thousand',
  'millions?',
  'billions?',
  'hundred',
];

/** A unit or a scale word right after a figure, which makes the figure an amount or a duration. */
const unitAfter = new RegExp(`^[\\s\\u00a0]*(?:${units.join('|')})(?![\\p{L}])`, 'iu');

/** A currency sign or code right before a figure. */
const currencyBefore =
  /(?:\p{Sc}|(?<![\p{L}])(?:usd|eur|brl|gbp|aud|jpy|ars|clp|uyu|pyg|dkk|czk|isk|gel|ils))[\s\u00a0]*$/iu;

/**
 * Words that name a year after them: "em 2025", "desde 2025", "reforma de 2025", "since 2025".
 * A bare "de" is not one: "renda de 2000" states an amount.
 */
const yearCue =
  /(?<![\p{L}])(?:em|desde|(?:ano|reforma|lei|decreto|mudança|mudanca) de|in|since)[\s\u00a0]+$/iu;

/**
 * What may follow a year: the end, a punctuation mark or a word that carries on the sentence. Any
 * other word may count something, as in "em 1900 vagas".
 */
const yearEnd =
  /^(?:[\s\u00a0]*$|[\s\u00a0]*[.,;:!?)\u2013\u2014-]|[\s\u00a0]+(?:e|que|pode|podem|mudou|mudaram|mudar|alterou|foi|foram|já|ja|and|may|might|changed)(?![\p{L}]))/iu;

/** A sign, a rate or a share right after a figure, which makes it an amount. */
const signAfter =
  /^[\s\u00a0]*(?:[\p{Sc}%/]|(?:por|per|ao|a|mensa(?:l|is)|anua(?:l|is))(?![\p{L}]))/iu;

/** A four-digit year standing alone: not part of a longer figure, a decimal or a grouped amount. */
const yearToken = /(?<![\p{N}.,])(?:18|19|20)\p{N}{2}(?![\p{N}]|[.,]\p{N})/gu;

/**
 * A text with each year it names left out, so its other figures can be read: only a figure after
 * a year word is a year, as in "a reforma de 2025"; "passou para 2000", "2025 euros", "2025€" or
 * "US$ 2025" states an amount and keeps its figure.
 */
export function withoutYears(text: string): string {
  return text.replace(yearToken, (year, offset: number) => {
    const after = text.slice(offset + year.length, offset + year.length + 24);
    const isYear =
      yearCue.test(text.slice(Math.max(0, offset - 12), offset)) &&
      !currencyBefore.test(text.slice(Math.max(0, offset - 6), offset)) &&
      !unitAfter.test(after) &&
      !signAfter.test(after) &&
      yearEnd.test(after);
    return isYear ? ' ' : year;
  });
}

/** A number in words right before a unit or a scale word: "três anos", "five-year". */
const spelledAmount = new RegExp(
  `(?<![\\p{L}])(?:${numberWords.join('|')})[\\s\\u00a0-]*(?:${units.join('|')})(?![\\p{L}])`,
  'iu',
);

/** The number words other than the articles "um", "uma" and "one". */
const countingWords = numberWords.filter((word) => !['um', 'uma', 'one'].includes(word));

/**
 * A bound or multiple written in words: "menores de dezoito", "dezoito ou mais", "under
 * eighteen", "o dobro".
 */
const spelledBound = new RegExp(
  `(?<![\\p{L}])(?:(?:menores|maiores|acima|abaixo|mais|menos|até|partir|mínima|minima|máxima|maxima|mínimo|minimo|máximo|maximo)[\\s\\u00a0]+de|under|over|above|below|least|most)[\\s\\u00a0]+(?:${countingWords.join('|')})(?![\\p{L}])|(?<![\\p{L}])(?:${countingWords.join('|')})[\\s\\u00a0]+(?:ou|or)[\\s\\u00a0]+(?:mais|menos|more|less|fewer)(?![\\p{L}])|(?<![\\p{L}])(?:dobro|triplo|quádruplo|quadruplo|double|triple|twice|thrice)(?![\\p{L}])`,
  'iu',
);

/** Any number in words other than the article "um", "uma" or "one". */
export const spelledNumber = new RegExp(
  `(?<![\\p{L}])(?:${countingWords.join('|')})(?![\\p{L}])`,
  'iu',
);

/** A scale word with no figure before it, so its number is written in words. */
const bareScale =
  /(?<![\p{N}][\s\u00a0]{0,3})(?<![\p{L}])(?:mil|milh(?:ão|ões|ao|oes)|bilh(?:ão|ões|ao|oes)|thousand|millions?|billions?)(?![\p{L}])/iu;

/**
 * A word after a figure that may scale it: any of one to three letters, such as "M", "bn" or
 * "tri", other than a few connectives, and the longer scale and multiple words; fail-closed, so
 * an abbreviation not listed still makes the figure unstated.
 */
const scaleLike =
  /^[\s\u00a0]*[-.(]?[\s\u00a0]*(?!(?:de|do|da|dos|das|e|é|a|à|ao|o|os|as|em|na|no|nas|nos|ou|um|que|se|com|sem|já|há|até|pra|ano|mês|mes|dia|and|or|to|of|in|on|is|are|for|the|per|por|at|day|eur|usd|brl|gbp|aud|jpy|ars|clp|uyu|pyg|dkk|czk|isk|gel|ils)(?![\p{L}\p{N}]))(?:\p{L}{1,3}(?![\p{L}\p{N}])|(?:tri|trilh|trili|trillion|quadrilh|quadrillion|bili|milhar|thousands|grand|lakh|crore|centena|dezena|década|decada|decade|hundred|dozen|dúzia|duzia|vezes|times|x(?![\p{L}])))/iu;

/**
 * A thousands mark other than a dot, a comma or a space, or an exponent or a product, any of which
 * splits a figure into pieces each stated alone.
 */
const otherGrouping = /\p{N}[\u2019\u2018\u02bc\u00b7_'\u00b4`eE^\u00d7x]\p{N}/u;

/** One separator before exactly three digits: a decimal in the locale, a thousand elsewhere. */
const ambiguousMark = /^\p{N}{1,3}[.,]\p{N}{3}$/u;

/**
 * Whether every figure a text writes is one the input states, read once in the locale and, before
 * a scale word, only as the scaled amount; and whether it writes no amount or duration in words.
 * Digits other than 0 to 9 fail it, so a figure cannot hide in another script.
 */
export function figuresStated(text: string, numbers: ReadonlySet<string>, locale: string): boolean {
  if (/[^0-9]/u.test((text.match(/\p{Nd}/gu) ?? []).join(''))) return false;
  if (
    [spelledAmount, spelledBound, bareScale, otherGrouping].some((pattern) => pattern.test(text))
  ) {
    return false;
  }
  const mark = decimalMark(locale);
  return figureTokens(text).every(({ token, end }) => {
    const zeros = scaleAfter(text, end);
    if (zeros === undefined && scaleLike.test(text.slice(end, end + 24))) return false;
    // "10,000" in Portuguese or "1.500" in English, alone or in a run: stated only if both
    // readings are.
    const both = [token, ...figurePieces(token)]
      .filter((piece) => ambiguousMark.test(piece) && piece.includes(mark))
      .map((piece) => readToken(piece, undefined));
    const readings = localeReadings(token, mark)?.concat(both.flatMap((read) => read ?? []));
    if (readings === undefined || both.includes(undefined)) return false;
    return readings.every((read) => numbers.has(zeros === undefined ? read : shifted(read, zeros)));
  });
}
