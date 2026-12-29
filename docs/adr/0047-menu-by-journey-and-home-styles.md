# ADR-0047: The menu follows the journey, and the home has three styles

- Status: Accepted
- Date: 2026-12-17
- Amends: [ADR-0020](0020-themeable-ui.md) (a thirteenth appearance axis, `homeStyle`), [spec 0006](../specs/0006-design-system-and-theming.md) (shell, home, defaults)
- Spec: [#605](https://github.com/fernandolisboa/arca/issues/605); this record lands with the menu, ticket [#606](https://github.com/fernandolisboa/arca/issues/606); the rest of the spec builds on it in [#607](https://github.com/fernandolisboa/arca/issues/607) to [#613](https://github.com/fernandolisboa/arca/issues/613)

## Context

The menu was a flat row of seven pages (eight for an admin), in the order they shipped. The questionnaire, the routes and the family plan, three of the pages a family uses most, were not in it: other pages linked to them. Nothing in the menu told a family in which order the work goes. Every screen also looked the same: a white card, a grey border, the logo as the only picture.

The owner asked for a review of structure, fonts and layout and for images and movement. Three directions were prototyped on 2026-12-17 (Diário de bordo, Mapa da travessia, Painel sereno). They share the menu, the page header, the illustrations and the buttons, and differ in the home and in theme, font, corners and wide menu. The owner asked for all three as a setting, with Diário de bordo as the default.

## Decision

- **A menu in five areas, in the order of the journey.** Início; Família (Pessoas, Relato, Questionário); Destinos (Comparar destinos, Rotas); Plano (Plano da família, Relatórios, Documentos, Revalidação, Saída do país); Cofre. One pure map in `apps/web/src/navigation.ts` lists the areas and their pages and maps a path to its area and page by the longest page path that covers it, so `/family/plan` is in Plano and a single report in Relatórios. An area leads to its first page. URLs do not change; a page whose data is not ready shows its own empty state, so the menu never hides a page by the state of the case. "Regras" (admins) and "Configurações" stay outside the areas, where they were.
- **Every layout shows the areas; the pages show where there is room.** The top bar and the docks show the five areas, so a phone dock holds them with the Settings entry. The expanded side column (now 240 px, so the longest page name fits) and the menu panel list each area's name over its pages. Where the pages are not in view (top bar, docks, collapsed side column) the current area's pages sit as a row of tabs at the top of the content, scrolling sideways on a phone; an area with one page has none. The area of the page on screen is marked with `aria-current="true"` (or `"page"` when its link is that page), the page itself with `aria-current="page"`. The tour points at the area that holds each step's page.
- **The home style is a thirteenth appearance axis.** `homeStyle` (attribute `data-home`; `logbook`, `map`, `dashboard`; default `logbook`) is stored, parsed and applied at boot like the other axes. The three homes render one shared summary, a pure function over queries the app already makes, so they never disagree about facts and need no new endpoint.
- **Looks are derived bundles, not stored state.** A "Visual pronto" sets five existing axes at once (theme, font, corners, wide menu, home style). The look in use is the one whose five values all match, otherwise "Personalizado"; nothing new is stored, and every axis stays changeable on its own. The built-in defaults become the Diário de bordo look, with the bottom dock on phones; stored choices win, as they do today.
- **Illustrations are inline SVG coloured by theme tokens.** React components in `packages/ui`, drawn from the mark's shapes, decorative (`aria-hidden`), with no text, no network request, no CSP change and no new dependency. Their colours are new tokens per theme and mode, adjusted for high contrast. Movement is CSS keyframes on transform and opacity only; every animated element rests in its final state, so the existing motion axis and `prefers-reduced-motion` leave a complete, still picture.

### Amendment, 2026-12-17 ([#610](https://github.com/fernandolisboa/arca/issues/610))

- **One stroke may move.** The Mapa da travessia draws its route once with a sixth keyframe, `draw`, on `stroke-dashoffset` of a path with `pathLength=1`. Like the others it rests at its final frame (the route whole), so motion off still leaves a complete, still picture. Everything else stays on transform and opacity.
- **The map's band is one ground per theme.** Its `band-*` tokens are the same in light and dark and need no high-contrast override: the band's text pairs reach 7:1 on its ground, which the contrast test checks.
- **The Painel sereno may read the queries of the pages it summarizes** (comparison, family plan, reports), each block loading and failing on its own, still with no new endpoint. The shared summary keeps the facts every style shows.

### Amendment, 2026-12-29 ([#635](https://github.com/fernandolisboa/arca/issues/635))

- **A dock entry may carry a short label.** Seven cells do not hold "Configurações" at 390 px, so docks show "Ajustes"; every other place keeps the full name.
- **Areas with one page stand apart in the grouped lists,** under a rule, so Cofre does not read as part of Plano.
- **Sign-out is in the top bar, the side column and the menu, not in the docks,** which have no room for an eighth cell: with any dock it is in Configurações › Conta.
- **A phone's dock labels stop growing where all of them still fit.** Seven cells at 390 px leave no room for a larger text size or a wide font, and a smaller whole label reads better than a cut one. Everything else keeps following the text size.

### Amendment, 2026-12-29 ([#640](https://github.com/fernandolisboa/arca/issues/640))

The Destinos card of the Diário de bordo and of the Mapa da travessia shows the comparison's first countries, as the Painel sereno's block already did. So all three homes may now read the comparison, which loads and fails on its own, stays fresh for five minutes and adds no endpoint. Each full page load of the home counts against the comparison's limit per session, shared with Comparar destinos.

### Amendment, 2026-12-29 ([#656](https://github.com/fernandolisboa/arca/issues/656))

The Painel sereno is no longer two columns: how tall each was depended on the family and the data, so one trailed off beside a blank. The next step now takes the width, with who has answered beside it, and the blocks come in rows of equal height, a shorter last row sharing the whole width. In the other two homes the cards of a row also end at the same height.

## Alternatives

- **Keep the flat menu and add the three missing pages.** Rejected: eleven items do not fit a phone dock or a top bar, and the order would still say nothing about the journey.
- **Hide pages until the case reaches them.** Rejected: a menu that changes with the data is harder to learn, and a family often wants to look ahead; the page's own empty state says what is missing.
- **Store the look as its own preference.** Rejected: it would drift from the five axes it sets, and a person who changes one option would have to know the look no longer applies.
- **Generated or photographic images, or an animation library.** Rejected: they add weight, network requests or a vendor, do not follow the theme, and cannot honour the motion setting as simply as CSS does.

## Consequences

- Every page of the journey is two taps away at most on a phone: the area in the dock, then its tab.
- The phone dock has five areas and Settings (seven cells for an admin, with Regras), fewer than the eight or nine it held before.
- The side column lists twelve entries, so on a short screen it scrolls on its own; every link keeps the 44 px touch target.
- A new page joins an area in the navigation map, with its label in `shell.pages`; the typecheck fails if its path has no screen.
