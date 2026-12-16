import type { ReportDocument } from '@arca/api-contract/client';
import * as pdfMakeBuild from 'pdfmake/build/pdfmake.js';
import fonts from 'pdfmake/build/vfs_fonts.js';
import type { DocumentWords } from '../knowledge/document-words.js';
import { reportPdf, withPassword } from './pdf-definition.js';

/**
 * Loaded only when a reader asks for a PDF, so pdfmake and its embedded fonts stay out of the app's
 * first load (ADR-0046). The browser build is CommonJS, which a bundler exposes as the default.
 */
const pdfMake = (pdfMakeBuild as unknown as { readonly default: typeof pdfMakeBuild }).default;
pdfMake.addVirtualFileSystem(fonts);

/** Builds the report's PDF in the browser and hands it to the browser to save. */
export async function downloadReportPdf({
  document,
  words,
  password,
  notice,
}: {
  readonly document: ReportDocument;
  readonly words: DocumentWords;
  readonly password: string;
  readonly notice: string | null;
}): Promise<void> {
  const definition = withPassword(reportPdf(document, words, notice), password);
  await pdfMake
    .createPdf(definition)
    .download(words.t('reports.download.fileName', { date: document.writtenOn }));
}
