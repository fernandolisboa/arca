/**
 * The password a reader puts on a report file (ADR-0046). The PDF format pdfmake writes checks a
 * password with a single SHA-256, so a short one falls to offline guessing: Arca suggests a random
 * one, and a reader's own must be long.
 */

/** Crockford's base32 alphabet: no I, L, O or U to misread. */
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const groups = 6;
const groupLength = 4;

/** The fewest characters a reader's own password may have. */
export const minPasswordLength = 12;

/** A random password of 120 bits, in groups of four: `7KQ2-…`. */
export function suggestedPassword(
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (bytes) =>
    crypto.getRandomValues(bytes),
): string {
  // 32 symbols divide 256 evenly, so the low five bits of each byte are uniform.
  const bytes = random(new Uint8Array(groups * groupLength));
  const characters = Array.from(bytes, (byte) => alphabet.charAt(byte % alphabet.length));
  return Array.from({ length: groups }, (_, index) =>
    characters.slice(index * groupLength, (index + 1) * groupLength).join(''),
  ).join('-');
}

/** Characters the format's password preparation (SASLprep) drops before it counts them. */
const dropped =
  /\u00AD|\u034F|\u1806|[\u180B-\u180D]|[\u200B-\u200D]|\u2060|[\uFE00-\uFE0F]|\uFEFF/gu;

export type PasswordProblem = 'short';

/** Why a password cannot seal the file; an empty one leaves the file open, by the reader's choice. */
export function passwordProblem(password: string): PasswordProblem | null {
  if (password === '') return null;
  const counted = password.normalize('NFKC').replace(dropped, '').match(/./gsu)?.length ?? 0;
  return counted < minPasswordLength ? 'short' : null;
}

/** Whether pdfmake refused the password's characters, rather than failing to build the file. */
export function isRefusedPassword(error: unknown): boolean {
  return (
    error instanceof Error &&
    /^(Prohibited character|Unassigned code point|Bidirectional|String must not contain)/u.test(
      error.message,
    )
  );
}
