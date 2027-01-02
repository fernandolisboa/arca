# Session review 2027-01-pt

The 2027 minimum wage in Portugal's four stored routes ([ADR-0032](../../../../docs/adr/0032-session-reviews-activate-through-a-reviewed-pull-request.md), [runbook](../../../../docs/runbooks/session-rule-review.md), [#220](https://github.com/fernandolisboa/arca/issues/220)). It writes `pt-d7` and `pt-d8` version 9 and `pt-d2` and `pt-d3` version 2, all from 2027-01-01. They correct nothing: versions 8 and 1 stay in effect until 2026-12-31. Every cited page was read on the Diário da República on 2027-01-02, São Paulo date.

## What changes

Decreto-Lei n.º 236-B/2026, of 31 December ([page](https://diariodarepublica.pt/dr/detalhe/decreto-lei/236-b-2026-1208661859), Diário da República n.º 252/2026, Suplemento, Série I), sets the guaranteed minimum monthly wage (RMMG) at EUR 970 (article 3.º), with effect from 1 January 2027 (article 7.º), and revokes Decreto-Lei n.º 139/2025, which set EUR 920 for 2026 (article 6.º).

The four routes measure the family's means against that wage net of the worker's 11% social security contribution (Portaria n.º 1563/2007, article 2.º, n.º 2; Lei n.º 110/2009, article 53.º), and `pt-d8` also asks for four gross wages of income from work (Decreto Regulamentar n.º 84/2007, article 31.º-A, n.º 1, c):

| Route | Item | 2026 | 2027 |
| --- | --- | --- | --- |
| `pt-d7` | `household-income`, a requirement | EUR 818.80 net, from EUR 920 | EUR 863.30 net, from EUR 970 |
| `pt-d8` | `remote-income`, a requirement | EUR 3,680 | EUR 3,880 |
| `pt-d8` | `household-means`, a requirement | EUR 818.80 net | EUR 863.30 net |
| `pt-d2`, `pt-d3` | `household-means`, an assessment | EUR 818.80 net | EUR 863.30 net |

In each version the wage's amount, the titles that state it and the decree's source change (`dl-236-b-2026` in place of `dl-139-2025`), and nothing else: the scale (100%, 50% and 30%), the 11%, the family rules, the fees, the durations, the other assessments and the documents are those of the versions before. The other pay floors the routes name are multiples with no figure (the IAS and the average gross annual wage in `pt-d3`, 12 times the IAS in `pt-d2`), so the 2027 IAS changes no item.

The cases are those of the versions before, evaluated under the rules of 2027-01-01 with their facts as of the same dates as before. An income that sat on a 2026 threshold, or a cent under it, sits in the same place on the 2027 one, so every case keeps its result and still tests the boundary its name says.

## What was looked for

The gazette's search, newest first, on 2027-01-02, for every act the four versions cite: Lei n.º 23/2007, Decreto Regulamentar n.º 84/2007, Portaria n.º 1563/2007, the Código dos Regimes Contributivos, Lei n.º 7/2001, the consular fee table (Portaria n.º 229/2021) and Portaria n.º 91/2025/1, Portaria n.º 328/2018 and Despacho Normativo n.º 4/2018, and for acts on visas, means of subsistence, the Startup Visa and the Tech Visa. The newest issue read is Diário da República n.º 252/2026 of 2026-12-31 with its supplement.

- **The 2027 budget law** (Lei n.º 71-D/2026, article 354.º) rewords article 3.º of Lei n.º 23/2007, but only n.º 1, d), v), vi), vii) and ix), and n.º 4, on residence for investment, for requests filed after 1 May 2027 (article 383.º). `pt-d3` cites n.º 1, a), which it leaves as it was, and none of the four routes is the investment permit. The law amends no other cited act, and the worker's 11% stays.
- **Decreto-Lei n.º 233/2026** names Lei n.º 7/2001 for the surviving partner's right of habitation and does not amend it.
- **The 2027 IAS** (Portaria n.º 620-E/2026/1) is stated by no item.
- **The consular fee.** No portaria after Portaria n.º 91/2025/1; the fee table's yearly update (article 29.º) names sections II to VII and IX, not section VIII, the visas, so the EUR 110 stays.
- Nothing newer amends Decreto Regulamentar n.º 84/2007 (after Decreto Regulamentar n.º 1/2024), Portaria n.º 1563/2007, Portaria n.º 328/2018 or Despacho Normativo n.º 4/2018.

Every quote was found again on its page by the app's quote check, which read all the cited pages that day.

## Rounds

One adversarial round, on both angles: every changed value, quote, case boundary and Portuguese text against the provisions, and anything official up to 2027-01-02 that makes a route wrong in 2027. It found nothing against the rules of any version. It raised two points about the record: `pt-d7`'s evidence does not quote the decree's date of effect, which the five-passage limit keeps open (leftover 2), and whether every source was read again on the date its `verifiedAt` states, which the quote check had done, so nothing changed. With nothing to correct in the rules, there was no second round.

## Leftover

1. **The leftovers of the versions before stand, except the 2027 minimum wage, which this review stores**: [2026-11-pt](../2026-11-pt/README.md), [2026-11-pt-documents](../2026-11-pt-documents/README.md), [2026-11-pt-d2](../2026-11-pt-d2/README.md) and [2026-11-pt-d3](../2026-11-pt-d3/README.md).
2. **`pt-d7`'s evidence does not quote the date of effect.** Its `household-income` requirement already carries five passages, the limit, so it quotes article 3.º of the decree (the amount) and not article 7.º (1 January 2027), which the other three routes quote. The date is the version's `effectiveFrom`, not a value of the item.
3. **A request filed in 2026 and decided in 2027.** No text read says which year's wage applies; a version is picked by the date of the evaluation.
4. **The mainland wage.** The decree applies to mainland Portugal (article 2.º, as in 2025); Madeira and the Azores set higher regional wages. The routes use the mainland amount, as the versions before did: Portaria n.º 1563/2007 points to the wage of the Código do Trabalho, and no text read ties a visa's means to the region where the applicant will live.
5. **Dates to watch.** The wage changes every 1 January; the agreement the decree's preamble cites foresees EUR 1,020 for 2028, which only a new decree makes law. The budget law's change to article 3.º of Lei n.º 23/2007 applies from 1 May 2027 and touches no stored route.
6. **Production rows were not read.** This session has no database credentials; the proof of publishing is the production build, which runs the migration.
