# ADR-0048: Finances come in from a Feudo summary file, checked line by line

- Status: Accepted
- Date: 2026-12-28
- Spec: [#630](https://github.com/fernandolisboa/arca/issues/630); this record lands with ticket [#631](https://github.com/fernandolisboa/arca/issues/631). The optional connection ([#632](https://github.com/fernandolisboa/arca/issues/632)) reuses the same contract, preview and save

## Context

The family's balances and incomes already live in Feudo, the owner's personal finance app. Typing them again into the questionnaire is slow and goes stale. Feudo writes a summary file for Arca (format `feudo-arca-summary` version 1, Feudo's ADR-0015): account balances and investments, and the monthly average of each income category over the last whole months. Feudo's LGPD export is not used: it has no income category computed and carries far more than Arca needs.

A balance is not an immigration fact on its own. An account may be joint, a category may be counted differently by a route, and a figure may be old. So the person decides what goes into the case.

## Decision

- **The file is read on the device and only figures leave it.** The browser checks the file against the contract (`packages/domain/src/case/feudo-summary.ts`), keeps the institution, account name and product on screen, and sends the API only references, kinds, amounts, currencies, read dates, the joint flag and the income averages. The API contract has no field for a name, so none can be stored or logged. A position with no institution and no name (what the connection sends when names are not authorized) shows as "Conta 1", "Conta 2".
- **Two calls, and only the second writes.** `POST /case/imports/feudo/preview` compares the figures with the person's own finances and stores nothing. `POST /case/imports/feudo` takes the lines the person confirmed, matches them again on the server and writes them through the same path as the questionnaire (`saveState`), so row-level security, limits and the closing of other members' answers apply. It writes only on the viewer's own person and never sets "assets recorded in full".
- **Mapping and matching are pure functions** (`previewFeudoImport`, `planFeudoImport`): salary, self-employment and benefits suggest active income; yields and rent received suggest passive; profit distribution and other have no suggestion and must be chosen. The source country is suggested as Brazil. A joint account asks for the person's share and may be linked to an asset they already co-own. An empty balance is left out by default, and a currency Arca does not hold is shown and left out.
- **A link remembers where a line came from.** `cases.feudo_link` holds, per person and file line, a snapshot of what was imported and, for a position, the asset it became. A later file updates linked lines in place. It is readable and writable only by the person's own account, is erased with the account, is in the data export, and goes with the asset owner row it names.
- **A hand edit wins, by comparing with the snapshot.** If the asset's value, currency or date, or the income's kind, amount or country, differs from what was imported, the line shows as changed by hand and is left alone unless the person picks otherwise. Nothing has to hook into the questionnaire to delete links, so no write path can forget to. Removing a line removes its link (cascade) and the next file offers it as new. Incomes have no IDs: a linked income is found by its kind, amount and country.
- **An amount the person adjusted stays adjusted.** When the confirmed income differs from the file's average (for example, a partner's deposits in a joint account), the link records it, so a later file does not silently bring the average back.
- **A line that matches what the case already has is not guessed.** When the person already typed a similar asset or income, the line comes with no action chosen.

## Alternatives

- **Upload the file and parse it on the server.** Rejected: bank and account names would reach the API and its logs for no use.
- **Delete the link when a line is edited by hand.** Rejected: every write path (questionnaire, answer acceptance, free text) would have to remember to do it; comparing with a snapshot cannot be forgotten and gives the same outcome.
- **Import without review.** Rejected: joint accounts, income kinds and adjustments need the person.
- **Sum everything into one asset and one income.** Rejected: routes treat liquidity, currency and income kind differently, and updates would lose the person's choices.

## Consequences

- The file is not signed. A person could edit it, which is the same as typing the figures by hand: imported values count as their own answers and no more.
- A link keeps only the latest import. The only history is the audit event, which carries counts, never amounts.
- A change in Feudo's format needs a new contract version here; a file of another version is refused.
