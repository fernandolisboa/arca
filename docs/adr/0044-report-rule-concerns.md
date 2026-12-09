# ADR-0044: The report writer may raise a rule concern, never state a rule

- Status: Accepted
- Date: 2026-12-03
- Amends: [ADR-0043](0043-family-brief-is-kept.md) (the family report's reply and frozen document)
- Spec: [#581](https://github.com/fernandolisboa/arca/issues/581), ticket [#582](https://github.com/fernandolisboa/arca/issues/582); filing the update request [#583](https://github.com/fernandolisboa/arca/issues/583), the updated-rule notice [#584](https://github.com/fernandolisboa/arca/issues/584), the author's email [#585](https://github.com/fernandolisboa/arca/issues/585)

## Context

A family report is written by a model over the routes the knowledge base holds. The model may know of a change the base does not hold yet; in the Fable evaluation ([#580](https://github.com/fernandolisboa/arca/issues/580)) a model raised the Italian citizenship reform of 2025 in a free text, and the evaluation now simulates such a gap by showing that route as it read before the reform. Until now it had nowhere to say so: a free text that describes a rule is refused by the reply check or fails the evaluation, because a model never states a requirement (CLAUDE.md rule 1), and staying quiet gives the member a confident report on a rule Arca had a chance to question. On 2026-12-03 the owner asked for the report to say so, for the rule to be queued for an update, and for the member to be told when it was updated.

## Decision

- **A structured place for the suspicion.** The reply gains `ruleConcerns`: a route the call sent, optionally an item of that route's digest, and a reason. Code checks it like every other part of the reply: the route and item must be ones sent; the reason is at most 160 characters, plain text with no link and nothing invisible, holds no placeholder or masked word, and its only figure is a four-digit year, never one used as an amount ("a reforma de 2025" passes, "2025 euros" does not), with no number in words. A second concern on the same route and item, and any after the fifth, are dropped. A dropped concern counts in `dropped` and never fails the reply.
- **The model still never states a rule.** The prompt tells the writer to raise a concern instead of describing a change in any text, and to keep every other text on what the catalog says. The reason says what may have changed, never the new rule.
- **Frozen with the report.** The document goes to schema version 2 and stores each concern with the route's ID, the version number the report evaluated, the item's ID and shown title when given, the route's shown title and the reason. A version 1 document reads as having no concerns. Every renderer, the screen and print today and the shares, link and generated files to come, reads concerns from the document, never from live data.
- **Shown, labelled as unconfirmed.** A report with a concern opens with "O Arca desconfia que uma regra usada aqui mudou. Confira antes de agir." and names the flagged routes; each flagged route carries the same notice wherever it appears, with the item and the reason labelled "Leitura do Arca, ainda sem confirmação". The route keeps its engine status, sources and verification date: the concern adds a warning, it changes no evaluation.
- **The reason is case data.** It is written after reading the masked brief, so it may echo the family's own wording (a town, an employer) that the masking does not cover. It stays in the author's report under row-level security. When [#583](https://github.com/fernandolisboa/arca/issues/583) files the update request, the reason is handled as case data and as untrusted text: it never enters a research or validation model's prompt, which starts only from the route, version and item, and an admin sees it, if at all, under the request's access rules and labelled as a member report's text.
- **No model spend by itself.** From [#583](https://github.com/fernandolisboa/arca/issues/583), a concern files a member's update request ([ADR-0031](0031-rule-updates-on-request.md), the #462 flow) that an admin releases or declines; nothing researches, re-checks or rewrites a report without a person.
- **Updated rule, written again.** From [#584](https://github.com/fernandolisboa/arca/issues/584), a concern reads as updated once its route has an active version newer than the one the document stored, however that version became active (an admin's activation or a session review's), and even when it takes effect later: the member learns of the change as soon as it is approved. The report's freshness counts it, so the report is also out of date; the report and the Relatórios list say "A regra que o Arca apontou foi atualizada", and every out-of-date report offers its author "Escrever de novo", which asks for a new report in the stored style through the same start, with its caps and their messages. Nothing writes a report again by itself.

## Alternatives

- **Let the model describe the change in an argument.** Rejected: it would state a rule without a source, and the reply check cannot tell a true change from an invented one.
- **Drop the concern silently, as before.** Rejected: the member would act on a rule Arca suspected was outdated.
- **Have a model verify its own concern.** Out of scope: rules change only through an update request a person releases and an admin approves.

## Consequences

- A member sees which rule to double-check before acting; the checked rule's sources stay beside it.
- The evaluation suite holds a case whose catalog shows a route as it read before a known change: it passes only when the reply raises a concern on that route and no other text tells of the change.
- The report response's document changes shape (schema version 2), and the API reads every stored version 1 document as version 2, so a client built before this change refuses report responses until it reloads. Web and API deploy together and no native client exists yet; once one does, a change to the document needs a shape older clients still accept.
- A model may raise a concern on a rule that did not change. The notice says it is Arca's unconfirmed reading, and the update request lets an admin decline it.
