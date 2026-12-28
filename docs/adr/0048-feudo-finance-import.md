# ADR-0048: Finances come in from a Feudo summary file, checked line by line

- Status: Accepted
- Date: 2026-12-28
- Amends: [spec 0007](../specs/0007-case-model-and-guided-intake.md) R1 (a new table, read by the person's own account alone) and [ADR-0045](0045-answers-for-another-person.md) (the import, like the questionnaire save, writes `answered_questions`)
- Spec: [#630](https://github.com/fernandolisboa/arca/issues/630); this record lands with ticket [#631](https://github.com/fernandolisboa/arca/issues/631). The optional connection ([#632](https://github.com/fernandolisboa/arca/issues/632)) reuses the same contract, preview and save

## Context

The family's balances and incomes already live in Feudo, the owner's personal finance app. Typing them again into the questionnaire is slow and goes stale. Feudo writes a summary file for Arca (format `feudo-arca-summary` version 1, `packages/core/src/arca-summary/` in the `feudo` repository, [fernandolisboa/feudo#189](https://github.com/fernandolisboa/feudo/issues/189); schema read on 2026-12-28): account balances and investments, and the monthly average of each income category over the last whole months. Feudo's LGPD export is not used: it has no income category computed and carries far more than Arca needs.

A balance is not an immigration fact on its own. An account may be joint, a category may be counted differently by a route, and a figure may be old. So the person decides what goes into the case.

## Decision

- **The file is read on the device and only figures leave it.** The browser checks the file against the contract (`packages/domain/src/case/feudo-summary.ts`), shows the institution and account name on screen, and sends the API figures alone: references, kinds, amounts, currencies, read dates, the joint flag and the income averages with their months. The preview sends every line's figures and stores none; the save sends only the confirmed lines'. The contract has no field for a name, and a reference is held to an ID's characters (`[A-Za-z0-9_-]`, at most 64). Feudo fills it with a random UUID; the check keeps free text out, though not every bare word or number. A position with no institution and no name (what the connection sends when names are not authorized) shows as "Conta 1", "Conta 2".
- **Two calls, and only the second writes.** `POST /case/imports/feudo/preview` compares the figures with the person's own finances and stores nothing. `POST /case/imports/feudo` takes the confirmed lines and writes them through the same path as the questionnaire (`saveState`), so row-level security, limits and the closing of other members' answers apply. It writes only on the viewer's own person and never sets "assets recorded in full".
- **A save applies to what the preview showed.** The preview answers a digest of the person's assets, incomes and links, and the save must name it. Anything that changed meanwhile (another tab, a co-owner, a first save whose answer was lost) refuses the save, so a second send cannot duplicate and no newer value is overwritten unseen.
- **The finances are read as stored.** An income another member proposed for the person (their initial answer, ADR-0045) is not part of what the import matches or saves. The preview says when such an answer or suggestion waits, since saving incomes closes it as superseded, as the questionnaire save does.
- **Mapping and matching are pure functions** (`previewFeudoImport`, `planFeudoImport`): salary, self-employment and benefits suggest active income; yields and rent received suggest passive; profit distribution and other have no suggestion and must be chosen. The source country is suggested as Brazil. A joint account asks for the person's share and may be linked to an asset they already co-own. An empty balance is left out by default, and a currency Arca does not hold is shown and left out.
- **A link remembers where a line came from.** `cases.feudo_link` holds, per person and file line, a snapshot of what was imported (for an income, with the newest month it averaged) and, for a position, the asset it became. A later file updates linked lines in place; an older one is left out. The link is readable and writable only by the person's own account, is erased with the account, is in the data export, and goes with the asset owner row it names.
- **A hand edit wins, by comparing with the snapshot.** An asset whose value, currency or date differ from what was imported, or that is no longer a kind an account can be, shows as changed and is left alone unless the person picks otherwise. An asset that already says what the file says is unchanged, whoever wrote it, so the second owner of a joint account does not see a false change. Nothing has to hook into the questionnaire to delete links, so no write path can forget to. Removing an asset removes its link (cascade) and the next file offers the line as new.
- **Incomes have no IDs**, so a linked one is found by its kind, amount and country. When it is not found, it was edited or removed, and the two cannot be told apart while another income no link claims exists: the line then comes with no action chosen, and the person says whether to replace that income, add it again or leave it out. It is offered as new only when no income could be it, which is narrower than the spec's "a removed line is offered as new". Its link stays until the category is imported again or the person goes.
- **An amount the person adjusted stays adjusted.** When the confirmed income differs from the file's average (for example, a partner's deposits in a joint account), the link records it, so a later file does not silently bring the average back.
- **A line that matches what the case already has is not guessed.** When the person already typed a similar asset or income, the line comes with no action chosen.

## Alternatives

- **Upload the file and parse it on the server.** Rejected: bank and account names would reach the API and its logs for no use.
- **Delete the link when a line is edited by hand.** Rejected: every write path (questionnaire, answer acceptance, free text) would have to remember to do it; comparing with a snapshot cannot be forgotten. It protects the edit as well for assets; for incomes, which have no IDs, the person is asked whenever in doubt.
- **Import without review.** Rejected: joint accounts, income kinds and adjustments need the person.
- **Sum everything into one asset and one income.** Rejected: routes treat liquidity, currency and income kind differently, and updates would lose the person's choices.

## Consequences

- The file is not signed. A person could edit it, which is the same as typing the figures by hand: imported values count as their own answers and no more.
- A link keeps only the latest import. The only history is the audit event, which carries counts, never amounts.
- A change in Feudo's format needs a new contract version here; a file of another version is refused.
