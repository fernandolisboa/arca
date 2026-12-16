import { readFile } from 'node:fs/promises';

/**
 * Opens a downloaded PDF with pdf.js, with or without a password, and answers the text of its first
 * page, or why it would not open.
 */
export async function openPdf(
  path: string,
  password?: string,
): Promise<{ readonly text: string } | { readonly refused: 'needed' | 'wrong' }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(await readFile(path));
  try {
    const task = pdfjs.getDocument({
      data,
      ...(password === undefined ? {} : { password }),
      useSystemFonts: false,
      useWasm: false,
      isOffscreenCanvasSupported: false,
    });
    const document = await task.promise;
    const page = await document.getPage(1);
    const { items } = await page.getTextContent();
    const text = items.map((item) => ('str' in item ? item.str : '')).join(' ');
    await task.destroy();
    return { text };
  } catch (error) {
    if (error instanceof pdfjs.PasswordException) {
      return { refused: error.code === pdfjs.PasswordResponses.NEED_PASSWORD ? 'needed' : 'wrong' };
    }
    throw error;
  }
}
