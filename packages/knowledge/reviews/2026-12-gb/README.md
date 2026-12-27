# Session review 2026-12-gb

`gb-skilled-worker`, the United Kingdom's one stored route, for the changes the Statement of Changes to the Immigration Rules HC 791 (laid 10 December 2026) makes in 2027 ([ADR-0032](../../../../docs/adr/0032-session-reviews-activate-through-a-reviewed-pull-request.md), [runbook](../../../../docs/runbooks/session-rule-review.md)). Read on 2026-12-27: HC 791 and its explanatory memorandum, Appendix Skilled Worker and Appendix Skilled Occupations as they stand before it, the Home Office fees table of 8 October 2026 and the Immigration and Nationality (Fees) Regulations 2018. HC 791 is the latest statement of changes, and no fees or health charge instrument followed the October table. The code check read every quote on its page the same day.

HC 791 takes effect in steps, so there are two versions. Version 3 stays as it is until 31 December 2026.

## Version 4, from 2027-01-01

These changes apply to certificates of sponsorship issued from 1 January 2027; an application on an earlier certificate follows the Rules of 31 December 2026.

- **Immigration Salary List closed** (APP ISL1, SW4, SW5, SW9). The £33,400 option is now only for a job that was once on the list, when SW 11.1 is met (the last permission was for a listed job, in the same occupation code or another job then on the list) or, for care workers, SW 6.1B. The new entrant's £33,400 and 70% of the going rate stay.
- **New Temporary Shortage List** (APP SW6, TSL1): 28 entries, for certificates issued on or before 31 July 2028, in place of the list that closes on 31 December 2026.
- **Prison officers and Approved Premises jobs** (APP SW1, SW3, SW7): a new assessment, `salary-prison-or-approved-premises`, for applications inside the UK. The spouse, partner and children titles now name the exception that lets these workers bring family (APP SW16, SW17).
- **Visa fees:** the reduced Salary List fee (£628, £1,235) is shown only for a certificate issued before 2027.

## Version 5, from 2027-01-27

The lower salary options of a worker with Skilled Worker permission since before 4 April 2024 last for applications before 4 April 2035, not 2030 (APP SW2). Everything else is version 4.

## Unchanged

£41,700, £37,500 and £33,400 with 90%, 80% and 70% of the going rate, English at B2, the funds, the surcharge, the full visa fees, the ages and the Afghan visa brake. The cases are version 3's, moved to each version's first day; those about a 29 February birthday keep their dates.

## Rounds

- **Round 1**, one reviewer on both angles (each item against its provision; anything official that makes the route out of date). No amount or date wrong. Fixed: the prison item did not say it needs a certificate from 2027; the Salary List item left out SW 11.1(b) and care workers and could read as 70% of £33,400; the family titles left out the prison exception; the occupation item did not say what applies to an earlier certificate.
- **Round 2**, on those fixes: see below.

## Leftover

1. **The reduced Salary List fee after 1 January is a reading.** The Fees Regulations give it to a certificate for "an occupation listed in the Immigration Salary List in Appendix Immigration Salary List", and that appendix is deleted. No official text says so in terms, and the fees table still has the rows. Read the next table.
2. **Settlement is not modeled.** From 27 January 2027 a Skilled Worker normally settles after 10 years; 5 years stay for a salary of at least £50,271, for Table 3 health and education jobs and for some earlier workers (APP SW10 to SW13). The route never stated a settlement time, so no item is wrong.
3. **Children's exception:** SW 32A.2 also excepts, inside the UK, a sole surviving parent or one with sole responsibility; the title points to the paragraph.
4. The leftovers of [2026-11-gb](../2026-11-gb/README.md#leftover) stay, except that its item 2 now has the prison exception in the titles.
5. **Production rows were not read.** The proof of publishing is the production build, which runs the migration.
