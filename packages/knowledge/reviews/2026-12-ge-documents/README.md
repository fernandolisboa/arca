# Session review 2026-12-ge-documents

The documents of Georgia's one stored route, `ge-property-short-term` ([#527](https://github.com/fernandolisboa/arca/issues/527), spec [#519](https://github.com/fernandolisboa/arca/issues/519)). Version 4 corrects version 3 from its date, 2026-09-01: it keeps every item of version 3 and adds the route's official document list, `documents` ([ADR-0032](../../../../docs/adr/0032-session-reviews-activate-through-a-reviewed-pull-request.md), [runbook](../../../../docs/runbooks/session-rule-review.md#documents)). Its new sources were read on 2026-12-16, São Paulo date, and say so; the other sources keep their dates.

## Where the list comes from

- The Public Service Development Agency's residence-permits page (`sda.gov.ge`), short-term permit: seven papers for the owner and seven for the owner's spouse and children. It repeats art. 12^2 of the Rules approved by Government Ordinance No 520 of 2014, as Ordinances No 574 of 2015, of 2021 and 2022, and No 146 of 2 April 2026 (in force on publication, before version 4's date; USD 150,000 in point (d)) worded it; the amending acts on `matsne.gov.ge` were read to confirm it.
- The Rules' general provisions on documents. The consolidated Rules are behind a paywall on `matsne.gov.ge`, so the version cites the first publication for the paragraphs no later ordinance touched (art. 2(2)(a), 3(5)-(6), 4(1), (3) and (7)), and the amending ordinance itself for the rest: No 120 of 2015 (art. 4(4), legalisation or apostille), No 574 of 2015 (art. 4(6), newborns), No 352 of 2019 (art. 4(5), proof of a family tie) and No 395 of 2023 (art. 4(3^1), passport validity). All twelve amending acts matsne lists for the Rules were read; none after Ordinance No 416 of 26 August 2026.
- The Law, art. 17(6), for the passport needing no translation.

## What version 4 adds

18 items: 9 for the owner, 9 for each family member.

- **Owner:** the application form, a copy of the travel document valid for at least 30 more days (a certified copy; no translation when the data are in Latin letters), a copy of the proof of lawful stay, the proof of ownership of the property, the accredited assessor's valuation, a 3×4 colour photo in electronic form, the fee receipt (not needed for a payment without cash the Agency can check); possible, since no fact records them: a health certificate if the Agency asks for one during an outbreak abroad, and the parents' consent for an owner under 18 whose application a representative under a power of attorney files.
- **Each family member:** the same form, passport copy, photo, fee receipt and possible health certificate; the proof of lawful stay (possible for a child under 1, since one born in Georgia under 6 months who has not left needs none and birthplace is not recorded); a copy of the owner's permit; the proof of the family tie, apostilled or legalised and with a certified Georgian translation; possible for a child under 18, the parents' consent as for a minor owner.

Reused kinds: `residence_permit_application_form`, `passport`, `legal_stay_proof`, `photograph`, `fee_payment_proof`, `medical_certificate`, `family_relationship_proof` and `parental_authorization`. New kinds: `property_ownership_proof`, `property_valuation_report` (both issued in Georgia) and `sponsor_residence_permit` (the permit of the person joined). **Brazil's document guide** gets no new version: the runbook asks a guide entry for each new kind, and the three new kinds are issued in Georgia. Of the reused kinds, Brazil's guide covers `passport`; `family_relationship_proof`, `parental_authorization`, `medical_certificate` and `photograph` have no entry yet (leftover 6); the others are issued in Georgia.

## Rounds

Two reviewers in round 1, one checking each item against its passage, the other looking for anything official that makes the list out of date or incomplete; one in round 2, on the changes.

- **Round 1.** Every quote found verbatim; every item asked of the right person; no item without a source; none of the cited first-publication paragraphs amended. Proven and fixed: the newborn exemption from the proof of lawful stay (art. 4(6)); the consent's note listed three of art. 3(6)'s four forms as if complete, and now says in writing, before the Agency's officer or electronically; "bank transfer" narrowed art. 4(7)'s payment without cash; the apostille note left out papers from a foreign embassy or consulate in Georgia (art. 4(4)); a minor owner's consent was missing; the source title did not name art. 2(2)(a); the certified-copy rule (art. 4(3)) was noted on the passport only; one pt-BR wording.
- **Round 2**, on the changes: nothing medium or above. Two pt-BR wordings fixed. No third round was needed.

The proposal check and the quote check (`ARCA_REVIEW_QUOTES=2026-12-ge-documents`, in `apps/api`) pass on the final files. `test/ge-property-short-term-documents.test.ts` checks the items by person and age on the review's cases, and on a variant with an owner under 18 and a child under 1.

## Leftover

1. **Paper originals after an online application.** Art. 16(3) of the Rules, as Ordinance of 2022 worded it, asks for every document except the photo on paper within 10 days of an application filed online; the Agency may otherwise leave it unconsidered. A procedural step, not a document, so not listed.
2. **Birthplace and age in months are not recorded,** so the proof of lawful stay reads as possible for every child under 1; an owner under 6 months old is not modeled.
3. **Who files for a minor is not recorded** (Law art. 17(2): the legal representative files; Rules art. 3(5): a parent filing needs no consent from the other), so the consent reads as possible for every person under 18; the Civil Code's emancipation exception to "minor" (art. 2(2)(a)) is not modeled.
4. **Proof of a family tie:** the title names marriage, birth and adoption certificates; art. 4(5) also accepts a paternity certificate and a guardian's appointment.
5. **The Law's publication 24** (Law of 10 December 2026, deleting art. 49^1 on surrogacy) appeared after version 3's sources were read; the articles cited are unchanged, so the sources still point to publication 23.
6. **Brazil's guide** has no entry for `family_relationship_proof`, `parental_authorization`, `medical_certificate` or `photograph`, which other routes reuse too; a later guide version can add them.
7. **Production rows were not read.** This session has no database credentials; the proof of publishing is the production build, which runs the migration.
