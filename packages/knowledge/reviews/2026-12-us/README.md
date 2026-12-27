# Session review 2026-12-us

The 2027 minimum investment of `us-eb5` ([#219](https://github.com/fernandolisboa/arca/issues/219)). Version 11 takes effect on 2027-01-01 and keeps version 10, its document list included, except for the investment amounts and the addresses its sources are read at ([ADR-0032](../../../../docs/adr/0032-session-reviews-activate-through-a-reviewed-pull-request.md), [runbook](../../../../docs/runbooks/session-rule-review.md)). It corrects nothing: version 10 stays the version in effect for petitions filed until 2026-12-31. Every source was read on 2026-12-27, São Paulo date.

## What version 11 changes

- **The minimum investment.** USD 937,500 in a targeted employment area or an infrastructure project, up from USD 800,000, and USD 1,250,000 elsewhere, up from USD 1,050,000, for petitions filed on or after 2027-01-01. The source is DHS's notice, [91 FR 86220](https://www.federalregister.gov/documents/2026/12/28/2026-26241/adjustment-of-the-eb-5-minimum-investment-amounts), document 2026-26241, effective 2027-01-01. It applies [8 U.S.C. 1153(b)(5)(C)(iii)](https://www.govinfo.gov/content/pkg/USCODE-2025-title8/html/USCODE-2025-title8-chap12-subchapII-partI-sec1153.htm): the standard amount follows CPI-U from January 2022, rounded down to USD 50,000 (1,050,000 × 1.195242 = 1,255,004, so 1,250,000), and the other amount is 75% of it (937,500). The `capital` requirement and the `investment` cost both change.
- **How long it holds.** The notice sets the amounts through 2031-12-31, and the requirement's title now says petitions filed from 2027 to 2031.
- **The U.S. Code's 2025 edition**, published since version 10, replaces the 2024 edition. The two editions of sections 1101, 1153, 1182, 1186b and 1202 were compared: no provision the route cites changed.
- **The eCFR pages** are read as of 2026-12-22, the day titles 8 and 22 are up to date as of. Of the parts the route cites, only 8 CFR 106.2 changed since version 10's reading, on 2026-11-30, when the EB-5 fee rule version 10 already follows took effect; its paragraph (d) states the same fees.

No fee changes on 2027-01-01. The Federal Register had, from 2026-11-18 to 2026-12-28, no other document on EB-5 and no final or proposed change to 8 CFR 103, 204 or 216 or to 22 CFR 22 or 42; the one on 8 CFR 106 is a proposal about premium processing times (2026-25482).

The cases are version 10's, evaluated by the rules of 2027-01-01 with the assets moved to the new amount: exactly USD 937,500 meets it and one cent less does not. A new case has a person with USD 800,000, enough until 2026-12-31, who is no longer eligible.

## Rounds

One adversarial round, on 2026-12-27: a reviewer checked every changed item, every fee and all 139 quotes against the official pages, and looked for anything newer in the Federal Register, the eCFR and the current U.S. Code. It found nothing against what version 11 changes, and one gap that version 10 already had (leftover 5). No item changed after the round, so there was no second one. The repository's reviewers then found gaps only in this record and in the research notes, fixed before the merge.

## Leftover

1. **The notice's date.** It is dated 2026-12-28, the day after this review; it was filed for public inspection on 2026-12-23, and govinfo already served the issue's text on 2026-12-27.
2. **The amounts of 2032.** The law adjusts them again on 2032-01-01, and no version has an end date, so a new version is due by then.
3. **The final rule after 91 FR 40676.** The notice says DHS will carry these amounts into the new regulation when it is final. No final rule yet.
4. **The lower amount decides.** The case does not record where the investment goes, so the requirement and the cost use USD 937,500 for everyone, and only the requirement's title gives the USD 1,250,000 asked elsewhere.
5. **Entry suspended for some nationalities.** [Proclamation 10998](https://www.govinfo.gov/content/pkg/FR-2025-12-19/html/2025-23570.htm) (90 FR 59717), in force since 2026-01-01, suspends the entry of immigrants from the countries it lists. Brazil is not one of them. `us-eb3` version 1 has an assessment for it; `us-eb5` does not say it yet, and its next version should.
6. **Earlier leftovers stay:** [version 10's](../2026-11-us-documents/README.md#leftover), except the first, which ended on 2026-11-30, and [version 9's](../2026-11-us/README.md#leftover), except the second, the 2027 amounts, which this review closes.
7. **One quote fewer.** An item holds at most five quotes, so `capital` no longer quotes the rule on gifted and loaned capital (1153(b)(5)(L)(iii)), which its title does not state. The source stays cited.
8. **Production rows were not read.** This session has no database credentials; the proof of publishing is the production build, which runs the migration.
