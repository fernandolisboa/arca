# ADR-0043: The family brief is kept, private to its writer

- Status: Accepted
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

## Alternatives considered

| Option | Why not |
| --- | --- |
| Keep nothing, as ADR-0023 decided | The text is retyped for every draft, and no report can read the family's wishes |
| One brief per case that every member edits | Adults in one case may not want the others to read their wishes (the intra-family threat in SECURITY.md); merging briefs is out of spec #560 |
| Vault-encrypted brief | The family report must read it on the server to call the model; see above |
| Field encryption with a server key | Rejected by [ADR-0021](0021-stay-on-vercel-and-neon.md): a key every function can read gives little over row-level security |
