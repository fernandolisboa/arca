import {
  canonicalNumber,
  figurePieces,
  figureTokens,
  numbersIn,
  readToken,
} from '../quote-check/values.js';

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
  'dezessete',
  'dezoito',
  'dezenove',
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
  'dólares',
  'dolares',
  'reais',
  'real',
  'libras?',
  'ienes',
  'pesos?',
  'por cento',
  'pontos?',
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
  'points?',
  'thousand',
  'millions?',
  'billions?',
  'hundred',
];

/** A number in words right before a unit or a scale word: "três anos", "quinhentos mil". */
const spelledAmount = new RegExp(
  `(?<![\\p{L}])(?:${numberWords.join('|')})[\\s\\u00a0]+(?:${units.join('|')})(?![\\p{L}])`,
  'iu',
);

/** A scale word with no figure before it, so its number is written in words. */
const bareScale =
  /(?<![\p{N}][\s\u00a0]{0,3})(?<![\p{L}])(?:mil|milh(?:ão|ões|ao|oes)|bilh(?:ão|ões|ao|oes)|thousand|millions?|billions?)(?![\p{L}])/iu;

/**
 * Whether every figure a text writes is one the input states, read once in the locale and, before
 * a scale word, only as the scaled amount; and whether it writes no amount or duration in words.
 * Digits other than 0 to 9 fail it, so a figure cannot hide in another script.
 */
export function figuresStated(text: string, numbers: ReadonlySet<string>, locale: string): boolean {
  if (/[^0-9]/u.test((text.match(/\p{Nd}/gu) ?? []).join(''))) return false;
  if (spelledAmount.test(text) || bareScale.test(text)) return false;
  const mark = decimalMark(locale);
  return figureTokens(text).every(({ token, end }) => {
    const readings = localeReadings(token, mark);
    if (readings === undefined) return false;
    const zeros = scaleAfter(text, end);
    return readings.every((read) => numbers.has(zeros === undefined ? read : shifted(read, zeros)));
  });
}
