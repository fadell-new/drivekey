# USB KEY — Design Direction

## World

**Quiet instrument panel.** Graphite and charcoal planes separated by hairlines, a single blue
signal colour, precise typography, and calm density. It should feel like a trustworthy desktop
utility that was designed, not a marketing dashboard.

## Tokens (see `src/styles.css`)

- Dark-first: bg `#0b0c0e`, surface `#111316`, raised `#181b1f`, hairline `#24282e`,
  strong line `#373d46`, ink `#ebeef2`, muted `#9aa3af`, faint `#808995`.
- Accent: text/icon blue `#6f9bff` (dark) / `#2563eb` (light); primary button surface
  `#2f63e6` with white text; soft accent wash for selected states.
- Status: ok `#3ec48c`, warn `#e8ae4a`, danger `#f06c6c` with matching low-alpha washes.
- Light theme mirrors the same roles on off-white `#f4f5f7` and white surfaces; every text role
  keeps ≥ 4.5:1 contrast.
- Typography: `Segoe UI Variable Text` / `Segoe UI` / `Noto Sans Thai` / `Leelawadee UI`;
  mono (`Cascadia Code`, `Consolas`) only for origins, URLs, IDs and timestamps. Headings 22–28px,
  weight 600, tracking -0.02em; body 14px; labels 13px; meta 12px.
- Geometry: 14px card radius, 10px control radius, 1px borders, soft offset shadows only.

## Composition

- 232px sidebar (brand, navigation, USB + Vault status). 56px top bar (page context, language,
  theme, Emergency Lock).
- Add Website: single surface form on the left with four hairline-separated sections; 360px
  sticky preview rail on the right; one primary action in the form footer. No nested cards, no
  numbered badge clutter, no decorative gradient text.
- Lists (Registry, Sessions) are dense rows with status chips and immediate actions.
- One authored entrance: 180ms fade/translate on route change; reduced-motion respected.

## Interaction & copy

- Controls name their action. Errors state the problem and the recovery. Destructive actions
  require confirmation. Hidden secrets are write-only; password fields offer show/hide.
- States covered: loading, empty, success, warning, error, vault locked, USB disconnected,
  authentication pending, session unavailable, recovery required.
- Icons: `lucide-react` at 1.75 stroke. No emoji as UI icons.
