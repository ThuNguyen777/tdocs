# Changelog

## 0.1.0 — first release

For Docusaurus 3.10.2 and React 19.3.0 (exact versions; see the README for why).

- Preset `docusaurus-theme-tdocs/preset`: classic, Mermaid, local search, this theme and — with `api` set — the Scalar
  API page, in one entry. Theme alone: `docusaurus-theme-tdocs`.
- Options `githubUrl`, `search`, `mermaid`, `api`, `theme.customCss`; a wrong option name or type stops the build and
  names the option.
- Design tokens (light and dark) behind every colour, size and radius; a project changes values in its own CSS, never
  names.
- Docs shell: full-width frame, navbar with local search and a light/dark switch, sidebar with 42 outline icons, right
  rail with *On this page* and *Related*, footer, template-drawn scrollbars. The open mobile menu sits above the page.
- MDX content blocks without an import: `Callout`, `CardGrid`, `Card`, `Steps`, `Step`, `ButtonRow`, `Button`,
  `GitHubButton`.
- API page: Scalar 1.69.0 self-hosted and loaded on that page only, sidebar matching the docs sidebar, *Test Request*,
  works under a Content Security Policy without `'unsafe-eval'`. A multi-file OpenAPI document stops the build.
- Labels in English and Vietnamese.
- The build stops when a `browserslist` target lacks CSS cascade layers (they would let Infima override the theme).
