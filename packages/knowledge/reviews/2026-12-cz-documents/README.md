# Session review 2026-12-cz-documents

The documents of the Czech Republic's one stored route, `cz-eu-blue-card` ([#527](https://github.com/fernandolisboa/arca/issues/527), spec [#519](https://github.com/fernandolisboa/arca/issues/519)). Version 6 corrects version 5 from its date, 2026-05-01. It keeps every item of version 5 and adds the route's official document list, `documents` ([ADR-0032](../../../../docs/adr/0032-session-reviews-activate-through-a-reviewed-pull-request.md), [runbook](../../../../docs/runbooks/session-rule-review.md#documents)). Its new sources were read on 2026-12-16 (São Paulo date) and are dated so. The other sources keep their dates.

## Where the list comes from

- **The Aliens Act** (No. 326/1999 Sb., version in force since 2026-06-12, the current one; its only listed amendment, No. 314/2025 Sb., is already in it):
  - the Blue Card's documents: § 42j(1) to (4);
  - the family permit's documents: § 42b(1), (2), (4) and (5);
  - the documents both cite: § 31(1), (3) and (5);
  - the official form: § 42(6), which covers the whole division, Blue Card included (§ 42a(2));
  - the age of documents and the paper original: § 55, which § 46(1) and (3) apply to long-term residence permits;
  - the passport for the long-term visa that collects the card or permit: §§ 17b and 108(3);
  - translation: § 169(2);
  - insurance: § 180j(3) and (4).
- **Decree No. 368/1999 Sb.**, §§ 1 and 2(a)(2): the photograph.
- **The Ministry of the Interior's portal** (`ipc.gov.cz`) was down for everyone from 2026-12-16 to at least 2026-12-18 (503 or timeouts, here and from GitHub). Version 6 no longer cites it (`ipc-blue-card`, `ipc-family`); the law states everything those pages were cited for:
  - the age of 18 for children: Civil Code (No. 89/2012 Sb.) § 30(1), coming of age at 18, the rule, with § 42a(1)(b) (a minor child); Aliens Act § 45(2), which names the age of 18 for a family reunification permit holder, is cited for the figure, since the quote check reads no Czech number words (§ 30 writes "osmnáctého");
  - the Blue Card's validity: Aliens Act § 44(7), its source now read from the fragment API's first page only.

## What version 6 adds

25 items: 13 for the principal and 12 for each family member.

- **Principal:**
  - the official form;
  - the travel document: the paper original, and for the visa that collects the card, issued in the last 10 years, with 2 blank pages, valid 3 months beyond the visa;
  - a 35 × 45 mm photograph;
  - proof of accommodation;
  - from age 15, a criminal-record document from the state of citizenship;
  - the employment contract;
  - proof of high qualification.
  - Possible, since no fact records them:
    - proof of funds (below);
    - for a regulated profession, the authorisation to practise it;
    - the Blue Card of another EU state, when filing in Czechia;
    - travel health insurance before the visa that collects the card (definite for someone living outside the EU, EEA and Switzerland);
    - if asked, criminal records from other states lived in;
    - if asked, proof of meeting infection measures.
- **Each family member:**
  - the form, travel document, photograph, accommodation and criminal record, as for the principal;
  - proof of the family relationship;
  - proof of the family's income.
  - Possible:
    - for a child under 18, the consent of a parent or guardian;
    - the permit another EU state issued as a Blue Card holder's family member;
    - travel health insurance before the visa;
    - the two "if asked" items.
- **Validity:** `P180D` wherever § 55(1) applies. That is every document except the travel document, civil-registry documents and photographs, and except the other state's permit and the insurance, which are proofs of a status rather than papers of a date.
- **Translation:** `certified` on the papers usually issued abroad. Under § 169(2), a document in any language other than Czech counts as not handed in without a certified Czech translation.
- **Kinds:**
  - Reused: `residence_permit_application_form`, `passport`, `photograph`, `accommodation_proof`, `police_certificate`, `employment_contract`, `qualification_proof`, `means_of_subsistence_proof`, `professional_authorization`, `travel_insurance`, `medical_certificate`, `family_relationship_proof`, `parental_authorization` and `income_evidence`.
  - New: `other_eu_residence_permit`, a permit another EU state issued.
- **Brazil's document guide** gets no new version. It covers `passport` and `police_certificate` already. The new kind is issued in another EU state. The other reused kinds have no entry yet, as in earlier reviews.

## Rounds

- **Round 1** had two reviewers: one checked each item against its provision, the other looked for anything official that makes the list out of date. Proven and fixed:
  - the translation rule now rests on the Aliens Act's own § 169(2) rather than the Code of Administrative Procedure, so Slovak is no longer exempt;
  - translation is now set on the papers issued abroad, not only four of them;
  - the 180-day limit now covers every item § 55(1) reaches;
  - the travel document carries § 108(3)'s conditions for the long-term visa;
  - the photograph now follows Decree No. 368/1999 Sb.;
  - the insurance titles name § 180j(4)'s treaty and written-undertaking exemptions;
  - the consent's note names all three exemptions;
  - the family-tie note now separates civil-registry documents (any date) from other proof (180 days).
- **Round 2**, on the changes:
  - § 46(1) also brings in § 31(1)(c), so proof of funds is now listed as possible;
  - the qualification documents get the 180-day limit;
  - the family income gets its § 46(3) quote;
  - pt-BR wording.
- **Round 3**, on those fixes, found no defect above low. Fixed after round 3, so seen by no reviewer:
  - `funds` gets the quote that the Blue Card is a long-term residence permit;
  - the consent's note says the reasons must be beyond the applicant's control;
  - two pt-BR wordings.
- **The repository's reviewers**, also after round 3:
  - proof of funds gets the 180-day limit;
  - the "if asked" items cite a source titled for § 42j(1)(e);
  - more pt-BR wordings;
  - a test of the age cut-offs.

The proposal check passes on the final files. The quote check (`ARCA_REVIEW_QUOTES=2026-12-cz-documents`, in `apps/api`) passes for every page on `e-sbirka.gov.cz`. Version 6 cites no page on `ipc.gov.cz`. `test/cz-eu-blue-card-documents.test.ts` checks the items by person and age on the review's main case, and on variants of that case living in Brazil and in Germany.

## Leftover

1. **Proof of funds:** § 42j(1)(a) lists only § 31(1)(a), (d), (e) and (g) for the Blue Card. § 46(1) applies § 31(1)(a) to (e) to every long-term residence permit. The item reads as possible until the Ministry's practice is read; the portal was unreachable.
2. **Apostille or legalisation:** the Private International Law Act (No. 91/2012 Sb.), § 12(1), gives a foreign public document the force of a Czech one only "with the prescribed verification", and the portal's tabs, where the Ministry spells this out, are not readable. So no item sets `apostille`, and Arca shows it as not known.
3. **Translation of normally Czech papers:** the contract, accommodation proof, income proof, authorisation to practise and insurance carry no translation field. § 169(2) still applies if one of them is in another language; the insurance note states § 180j(3)(a).
4. **On-request statements:** with the family income, the applicant may be asked for statements releasing the tax office from secrecy (§ 42b(1)(d)). They are not listed, since the item's quotes are at their limit of five.
5. **Not modeled:**
   - who files for a child, or lives with them, so the consent reads as possible for every child;
   - where the application is filed, so the insurance reads as possible for anyone living in the EU, EEA or Switzerland;
   - whether a job is regulated;
   - another EU state's Blue Card;
   - the photograph is not needed where an image is taken (§ 31(1)(e)), which the note says.
6. **Another EU state's permits** are tested against the `eu-free-movement` set, which also holds Iceland, Liechtenstein, Norway and Switzerland, so someone living there reads as "may apply" rather than "no".
7. **Fingerprints, image and interview** (§ 55(6), § 169k) are steps, not documents, so they are not listed.
8. **Version 7, from 2027-05-01, is owed** with the new average wage, and must keep version 6's documents.
9. **Production rows were not read.** This session has no database credentials. The proof of publishing is the production build, which runs the migration.
10. **Czech number words:** the quote check reads figures and number words in English, Portuguese, Spanish and Italian only, so the Civil Code's "osmnáctého" (§ 30) cannot evidence the age of 18; Aliens Act § 45(2) gives the figure. Teaching the check Czech number words would remove the need.
