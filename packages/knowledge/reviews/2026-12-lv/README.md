# Session review 2026-12-lv

The 2027 minimum monthly wage in Latvia's two stored routes ([ADR-0032](../../../../docs/adr/0032-session-reviews-activate-through-a-reviewed-pull-request.md), [runbook](../../../../docs/runbooks/session-rule-review.md)). It writes `lv-capital-investment` version 7 and `lv-remote-work` version 2, both from 2027-01-01. They correct nothing: versions 6 and 1 stay in effect until 2026-12-31. Every cited page was read on likumi.lv on 2026-12-27, São Paulo date.

## What changes

Cabinet Regulations No. 705 of 1 December 2026 ([id 372644](https://likumi.lv/ta/id/372644), Latvijas Vēstnesis 233, 3 December 2026) reword point 2 of Regulations No. 656 of 2015: from 1 January 2027 the minimum monthly wage for normal working time is EUR 820, no longer EUR 780.

Both routes ask for means of subsistence set by that wage, not by an amount of their own (Regulations No. 225 of 2017):

- `lv-capital-investment`: the minimum monthly wage a month for each person who asks for a permit (point 11.7) and 30 per cent of it for a child (point 12).
- `lv-remote-work`: at least the minimum monthly wage for a stay over 30 days (point 5.2).

So in each version the `subsistence-means` assessment now says EUR 820 in 2027, and the `minimum-wage-regulations` source is the amending act, since the page of Regulations No. 656 shows EUR 780 until the end of the year. Nothing else in either route follows the minimum wage: the investment, the payments, the fees and the insurance limit are amounts of their own, and the remote worker's pay follows the average gross wage of the previous year.

The means are an assessment in both routes, so no result changes. The cases are those of the versions before, evaluated under the rules of 2027-01-01 with their facts as of the same dates as before; the two leap-day cases keep their dates in 2030.

## What was looked for

The list of redactions on likumi.lv of every act the two routes cite. The only one that starts on or after 2027-01-01 and touches a cited provision is that of Regulations No. 656. The Immigration Law's next redaction is of 2027-12-31 and the child protection law's of 2028-07-01. likumi.lv lists two acts issued under the Immigration Law, neither new since November: Regulations No. 669 of 2026, on entry restrictions, and No. 277 of 2025, on priority services for businesses, which the November records do not name. Neither changes an item. Every other quote was found again on its page by the app's quote check.

## Rounds

One adversarial round, on both angles: every value tied to the wage or to a year against its provision, and anything official up to 2026-12-27 that makes a route wrong in 2027. It found nothing against either version. Its one point was this record, which left out Regulations No. 277 of 2025; fixed above. With nothing to correct in the rules, there was no second round.

## Leftover

1. **The leftovers of the versions before stand**: [2026-11-lv](../2026-11-lv/README.md), [2026-11-lv-documents](../2026-11-lv-documents/README.md) and [2026-11-lv-remote-work](../2026-11-lv-remote-work/README.md).
2. **A request filed in 2026 and decided in 2027.** No text read says which year's wage applies; a version is picked by the date of the evaluation.
3. **The remote worker's pay has no figure.** The average wage of the previous year comes from the Central Statistical Bureau, which is not on the `lv` list.
4. **Dates to watch.** Regulations No. 225 and the other earlier regulations lose force by 1 December 2027 at the latest, and the wage may change again on 1 January 2028: each is a new version.
5. **Production rows were not read.** This session has no database credentials; the proof of publishing is the production build, which runs the migration.
