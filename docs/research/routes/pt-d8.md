# pt-d8

Research notes for Portugal's D8 residence visa for remote work for employers or clients abroad, route `pt-d8` in `packages/knowledge/data/routes`. The seed research is in [portugal.md](../portugal.md#residence-visas); the audit procedure is in the [rule audit runbook](../../runbooks/rule-audit.md).

## Audits

### 2027-01-02, session review of the 2027 minimum wage

The [session rule review](../../runbooks/session-rule-review.md) of the guaranteed minimum monthly wage for 2027 ([#220](https://github.com/fernandolisboa/arca/issues/220)), together with [`pt-d7`](pt-d7.md), [`pt-d2`](pt-d2.md) and [`pt-d3`](pt-d3.md).

- **Version audited:** 8
- **Outcome:** version 9, from 2027-01-01, which keeps every item of version 8 and changes only the income from work, from EUR 3,680 to EUR 3,880 (four wages), and the net wage of the means test, from EUR 818.80 to EUR 863.30: Decreto-Lei n.º 236-B/2026 sets the wage at EUR 970 from 1 January 2027 and revokes Decreto-Lei n.º 139/2025. The record is [the review's](../../../packages/knowledge/reviews/2027-01-pt/README.md).
- **Amendments looked for,** up to 2027-01-02: the gazette's search for every act the route cites. The 2027 budget law (Lei n.º 71-D/2026) rewords only the investment paragraphs of article 3.º of Lei n.º 23/2007, which the route does not cite; nothing else changed.
- **Watch next:** the 2028 minimum wage decree, which has come out in November or December, is the next version, from 2028-01-01; the consulates' own list on `vistos.mne.gov.pt`, as in the 2026-11-25 entry.

### 2026-11-25, session review of the documents

The [session rule review](../../runbooks/session-rule-review.md#documents) of the route's documents ([#525](https://github.com/fernandolisboa/arca/issues/525)), together with [`pt-d7`](pt-d7.md).

- **Version audited:** 7
- **Outcome:** correction, version 8, from version 7's date, 2026-01-01, which keeps version 7 and adds the official document list from Decreto Regulamentar n.º 84/2007, and Brazil's document guide, version 2. The items, the rounds and the leftover list are in [the review's record](../../../packages/knowledge/reviews/2026-11-pt-documents/README.md).
- **Watch next:** the 2027 minimum wage version ([#220](https://github.com/fernandolisboa/arca/issues/220)), not stored yet, will be version 9, from 2027-01-01, and must keep version 8's documents; an official page with the consulates' own list (`vistos.mne.gov.pt`), once a host for it is on the official-domain list and readable.

### 2026-11-20, session review

- **Version audited:** 6
- **Outcome:** correction, version 7, from version 6's date, 2026-01-01, in the same session review as [`pt-d7`](pt-d7.md#2026-11-20-session-review) version 7, where the entry is. What changed, the rounds and the leftover list are in [the review's record](../../../packages/knowledge/reviews/2026-11-pt/README.md).
- **Watch next:** as in the `pt-d7` record. The 2027 version is version 8, from 2027-01-01.

### 2026-11-12, gazette PDFs

- **Version audited:** 5
- **Outcome:** correction, version 6, the same source changes as [`pt-d7`](pt-d7.md#2026-11-12-gazette-pdfs) version 6, where the entry is; `lei-23-2007-remote`, `dr-84-2007-income` and `dr-84-2007-work-link` cite the same republications.
- **Check loop:** 1 of 24 items match before; 3 of 24 in run 1 and 2 of 24 in run 2, the leftovers as in `pt-d7`'s entry.

### 2026-11-11, check loop

- **Version audited:** 4
- **Outcome:** correction, version 5 (pull request [#382](https://github.com/fernandolisboa/arca/pull/382)), the same two changes as [`pt-d7`](pt-d7.md#2026-11-11-check-loop) version 5, where the entry is.
- **Check loop:** 1 of 24 items match, the EU, EEA and Swiss set; the rest is `unreadable`, as in `pt-d7`'s entry.

### 2026-11-11

The first full audit by the runbook ([#356](https://github.com/fernandolisboa/arca/issues/356)), on demand, done together with [`pt-d7`](pt-d7.md). The two routes share every source but three; what they share is in [that record](pt-d7.md#2026-11-11), and this one holds what is D8's own.

- **Version audited:** 3
- **Outcome:** correction, version 4 (pull request [#379](https://github.com/fernandolisboa/arca/pull/379)), from version 3's own date, 2026-01-01, so it replaces version 3 entirely, and with it versions 1 and 2, which start on the same date. The pull request carries both routes.
- **Sources re-read** (all on 2026-11-11 UTC; pages of diariodarepublica.pt rendered with the session's Playwright and read from the saved text, gazette PDFs with `curl` and `pdftotext`):
  - `lei-23-2007-remote` (new): the consolidated Lei n.º 23/2007, article 61.º-B, read in full.
  - `dr-84-2007-income`, which was `dr-84-2007`, and `dr-84-2007-work-link` (new): the consolidated Decreto Regulamentar n.º 84/2007, article 31.º-A, read in full.
  - Shared with `pt-d7` and read as its record says: `lei-23-2007`, `lei-23-2007-age`, `-partner`, `-entry-ban`, `-conviction`, `-visa-validity`, `-visa-decision`, `-permit`, `-fees` and `-scope`, `portaria-1563-2007`, `portaria-1563-2007-period`, `dl-139-2025`, `codigo-contributivo`, `dr-84-2007-family`, `dr-84-2007-means`, `lei-7-2001`, `portaria-91-2025`, `portaria-229-2021` and `codigo-civil`.
  - Not readable: none of the cited sources. Not re-read: none. Secondary sources: none added.
- **Amendments looked for:** as in the `pt-d7` record, up to Diário da República n.º 218/2026 of 2026-11-10. Articles 61.º-B of the law and 31.º-A of the regulation read as they were added in 2022. No decree sets the minimum wage for 2027 yet ([#220](https://github.com/fernandolisboa/arca/issues/220)).
- **Leads:** as in the `pt-d7` record: the EUR 970 expected for 2027 has no decree.
- **Findings:**
  - Confirmed, unchanged: average monthly income from work over the last three months of at least four minimum wages, which the regulation does not make net (Decreto Regulamentar n.º 84/2007, article 31.º-A, n.º 1, c); the household means scale, net; the spouse rule; the exclusion of EU, EEA and Swiss citizens; the leap-day convention. The `household-means` requirement now also cites article 24.º-B, n.º 1, b), of the regulation.
  - Missing, now an assessment `remote-work`: the work is done remotely for people or companies domiciled or seated outside Portugal, shown by a work contract or an employer's statement, or by a company contract, a services contract or proof of services provided (Lei n.º 23/2007, article 61.º-B; Decreto Regulamentar n.º 84/2007, article 31.º-A, n.º 1, a) and b)). The case records the income from work, not for whom the work is done.
  - Missing, now an assessment `means-for-12-months`: Portaria n.º 1563/2007, article 5.º, n.º 6, asks the residence visa applicant for means assured for at least 12 months, "without prejudice" to the paragraphs before it. The portaria is from 2007 and this visa from 2022. N.º 6 names its proofs only for retirees and for people living on income from assets. N.º 1 sets another period, the visa's stay with its extension, for a residence visa for work as an employee or independent professional, and points to the documents of the visas for work in Portugal (articles 59.º and 60.º of the law); read from those documents, it does not reach remote work for someone abroad, but the text does not say so. The assessment therefore rests on n.º 6's own opening words and carries its "without prejudice" in the title; the country guide reads n.º 6 the same way. Which paragraph a consulate applies to this visa stays open ([OPEN-QUESTIONS.md](../../OPEN-QUESTIONS.md)).
  - The entry ban and conviction assessments, the partner, the adult children, the visa fee and the durations: as in the `pt-d7` record, with the same provisions.
  - Gaps kept, besides those of the `pt-d7` record:
    - The case records one monthly amount of income from work, not the average of the last three months that article 31.º-A, n.º 1, c), asks for; the requirement reads that amount.
    - The document attesting tax residence (article 31.º-A, n.º 1, d) belongs to the document checklist; the text does not say where the residence must be.
  - The cases file starts from version 3's cases: `extended-family-remote-income` became `extended-family-remote-income-between-the-bounds` and reads "missing information", one case pins the upper bound, and the partner and adult children cases are those of `pt-d7`.
- **Watch next:** as in the `pt-d7` record. The 2027 version is version 5, from 2027-01-01, and changes both the four minimum wages and the household means.
