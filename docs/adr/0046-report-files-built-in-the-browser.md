# ADR-0046: Report files are built in the browser, with pdfmake

- Status: Accepted
- Date: 2026-12-16
- Amends: [ADR-0010](0010-stack-revised.md) (adds the pdfmake dependency to the web client)
- Spec: [#560](https://github.com/fernandolisboa/arca/issues/560), ticket [#569](https://github.com/fernandolisboa/arca/issues/569); the PowerPoint file comes in [#570](https://github.com/fernandolisboa/arca/issues/570)

## Context

A reader of a family report can print it ([#565](https://github.com/fernandolisboa/arca/issues/565)), but the owner also asked for a designed PDF file they can keep or send, optionally protected by a password (spec #560). A report holds case data: names, the family's wishes, the routes they considered. Building the file on the server would send that document to a renderer and give the server a password it must never see; a headless browser on Vercel would also be a new service. ADR-0010 lists every dependency outside the base stack as needing an ADR.

## Decision

- **Built in the browser, from the stored document.** One pure function maps the frozen report document ([ADR-0043](0043-family-brief-is-kept.md)) to a pdfmake document definition: a cover with the title, date, concern and model notices and the strategies side by side; what Arca understood; each strategy with its moves, statuses, fees, timings, the rules and their sources, pros, cons and points to watch; the routes set aside; the leads; and the next steps as text. Its words come from the same i18n catalog as the screen. Tests compare definitions on a synthetic report, never bytes. The browser builds the file and saves it; nothing is uploaded.
- **Plain text and the knowledge base's links only.** Every text in the definition is a plain string, so a model's text is never read as markup. The only links are the sources' URLs as the knowledge base stores them. The definition names no image and no font to fetch: Roboto is embedded in the bundle (pdfmake's virtual file system), so building the file makes no request.
- **Optional password, never kept.** With a password, the file is encrypted with AES-256 (pdfmake's `userPassword` with PDF version `1.7ext3`, the standard security handler's version 5). The password lives only in the dialog's state, is cleared when the dialog closes, and is never stored or sent. Without one, the file opens freely: that is the reader's choice, and the dialog says so and that Arca cannot recover a forgotten password.
- **pdfmake 0.3, loaded on demand.** pdfmake (MIT, on pdfkit) is pinned in the catalog and loaded with dynamic `import()` only when a reader asks for a file, into a chunk under `assets/pdf/` that the service worker does not precache, so the app's first load and install do not grow. Its browser build runs under the current content security policy with no relaxation: its only `new Function` fallbacks sit behind a `globalThis` check every supported browser passes, it touches no Trusted Types sink, and it fetches nothing. The e2e suite downloads a file with and without a password under the production headers.
- **No new data flow.** Nothing leaves the browser, so [ARCHITECTURE.md](../ARCHITECTURE.md#data-flows) needs no row.

## Alternatives

- **Print to PDF only.** Kept for printing, but the browser's print dialog cannot set a password, and the printed page follows the screen's layout, not a document's.
- **Render on the server (headless Chromium or a PDF service).** Rejected: the report and the password would leave the browser, and it is a new service.
- **jsPDF.** Rejected: its encryption is RC4 only, and laying out tables and flowing text is left to the caller.

## Consequences

- The PDF chunk is about 1.7 MB (0.8 MB compressed), downloaded the first time a reader asks for a file; offline, the download fails with a message until it has been loaded once.
- The file has one layout whatever the screen's style, in the default theme's light colours; the PowerPoint file ([#570](https://github.com/fernandolisboa/arca/issues/570)) builds on the same component.
- A pdfmake update is a supply-chain change reviewed like any other; its embedded fonts and `new Function` fallbacks are checked again on each update.
