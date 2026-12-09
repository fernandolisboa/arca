# ADR-0043: The family brief is kept, private to its writer

- Status: Accepted; extended 2026-12-03 by [#564](https://github.com/fernandolisboa/arca/issues/564) (the family report, the second call that reads the brief); amended 2026-12-03 by [ADR-0044](0044-report-rule-concerns.md) (rule concerns in the report's reply and document)
- Date: 2026-12-02
- Amends: [ADR-0023](0023-free-text-intake-sends-the-writers-own-words.md) ("Arca keeps nothing of the text", for the brief only), [spec 0008](../specs/0008-free-text-intake.md) (the intake screen becomes the brief's editor), [ADR-0021](0021-stay-on-vercel-and-neon.md) (a number a member types into the brief is stored as typed)
- Spec: [#560](https://github.com/fernandolisboa/arca/issues/560), ticket [#562](https://github.com/fernandolisboa/arca/issues/562)

## Context

On 2026-12-02 the owner said the open text, where a member tells Arca about the family in their own words, is meant to be Arca's main entry, not a one-off way to fill the guided questions: it joins the family's facts with what the family wants (for example opening a family business abroad), and a later report reads it ([#560](https://github.com/fernandolisboa/arca/issues/560)). Under ADR-0023 the text lived only in the request: Arca kept nothing of it, so the member had to type it again for every draft, and nothing later could read it.

## Decision

- **One brief per member per case, stored.** `cases.family_brief` holds one plain-text row per member (`account_id` as key, the case, the text with the intake's 4,000-character cap, and an updated-at time). The member reads, replaces and deletes it through `GET`, `PUT` and `DELETE /v1/case/brief`; a write counts as a case write. The intake draft route is unchanged: the screen sends it the saved text, and it still stores nothing of its request or reply.
- **Private to its writer.** Row-level security, forced, lets `app_api` see and change only the row whose `account_id` is the request identity, and insert one only into a case that identity is a member of. No other member, and no admin (being an admin widens no case policy), reads it; `app_jobs` reads and deletes only the identity's own row, for erasure. Leaving the case deletes it through the foreign key to the member row. It is in the personal-data registry, the data export and account erasure, with its row in RETENTION.md.
- **Row-level security, not vault encryption.** The vault ([ADR-0018](0018-vault-encryption.md)) keeps documents the server never reads. Today the API reads the brief only to return it to its writer, and the screen sends the saved text to the unchanged intake draft route; the family report ([#564](https://github.com/fernandolisboa/arca/issues/564)) will read it on the server to send a masked copy to the model when its writer asks. So it is stored like the rest of the case's free text: under forced row-level security, in the database's encryption at rest and its backups. Encrypting it in the client would only move the plaintext into every request that needs it.
- **What reaches the model is unchanged.** Only when the writer asks does a masked copy leave Arca, through the masking ADR-0023 describes; nothing reads the brief on its own. The screen says so, and says that Arca keeps the text and that the writer can delete it.
- **Logs never hold it.** The brief, like the intake text, never enters a log, trace, error report or audit detail.

## Consequences

- The member writes once and edits; the home leads with the brief, and the questionnaire and the routes stay as the way to confirm and complete facts.
- A document or account number the member types is stored as typed, not in the encrypted fields that hold such numbers elsewhere; the screen asks the member not to write any, and every copy that leaves Arca is masked. Accepted for a text its writer alone reads and deletes. A deleted brief stays in Neon's restore window until it ends.
- A text that may name people and describe other adults and children now stays in the database while its writer keeps it. Private to the writer, erased with the account and in the export, this is accepted for a one-family app; SECURITY.md records it.
- The family report ([#564](https://github.com/fernandolisboa/arca/issues/564)) reads the same row, as a second model call that reads it on the writer's request.

## The family report, the second call (#564)

Added 2026-12-03. A member asks for a report in a style (dossier, dashboard or journey); Arca writes it in the background and keeps it, private to its author like the brief.

- **What the model receives, and nothing else.** One `ReportRequest`: the catalog digest (every active route's ID, country, title, tags and the IDs and titles of its items: public rule data); the family digest (people as placeholders such as `[P1]`, with their role relative to the author, age, citizenships, residence, education level, occupation labels and whether they are in the planning; relationships; for each route and principal the engine's status, each requirement's result, who it covers and could cover; cost totals and duration bounds; the open questions; the family plan); the author's brief, masked as ADR-0023 describes; and the locale. No name, document or account number, date of birth, amount of an asset or income, account or case ID, and no other member's brief. The Claude adapter's test pins the exact request.
- **Who reads what.** The request carries only the request ID into the workflow ([ADR-0009](0009-background-jobs-guarantees.md)). Its single step, never retried, reads which account the request belongs to through `app_jobs`, which sees only a request's ID and account, and then reads the case, the plan and the brief through `app_api` under that account's identity, so the step sees exactly what the author sees and no more. An unparsable reply, or one the check in code leaves with no usable strategy, is asked for once more, never a third time; the reply is checked in code (routes, people, numbers) before a report is stored.
- **One live request per account, at most 30 reports per author, 5 a day.** A request with no end after 15 minutes reads as stalled and blocks nothing. A report and its request are readable and deletable by their author alone, admins included; nobody changes a report. Leaving the case deletes both; they are in the registry, the export, erasure and RETENTION.md.
- **Logs and audit.** Nothing of the brief, the digests or the reply is logged; the audit event says only that a report was written or deleted, with its ID and counts. The admin's cost view reads `knowledge.report_usage`, which holds the model, prompt version, token counts and whether a report came out, with no account and no case.
- **Accepted residuals.** A report is frozen with the display names, the model's prose and the engine's results of the day it was written (spec #560), so another member's name and results stay in the author's reports after that member leaves, erases their account or stops sharing a fact; the report then reads as out of date, and the author deletes it. `app_jobs` can list every report request's ID and account, never its style, locale or outcome, so the step can find whose request it runs. An admin's cost view lists the newest 30 report calls with their time, outcome and token counts, with no account, so an admin who is also a member can tell when another adult asked for a report, never what it says. All three are accepted for a one-family app.
- **Out of date.** A report keeps the brief's update time and each move's fingerprint; it reads as out of date when the brief changed or a move's route or people no longer match today's evaluation, or, from [ADR-0044](0044-report-rule-concerns.md), when a route it flagged has a newer active version.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Keep nothing, as ADR-0023 decided | The text is retyped for every draft, and no report can read the family's wishes |
| One brief per case that every member edits | Adults in one case may not want the others to read their wishes (the intra-family threat in SECURITY.md); merging briefs is out of spec #560 |
| Vault-encrypted brief | The family report must read it on the server to call the model; see above |
| Field encryption with a server key | Rejected by [ADR-0021](0021-stay-on-vercel-and-neon.md): a key every function can read gives little over row-level security |
