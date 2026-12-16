# Changelog

## 0.2.0 — 2026-12-16

- Dark mode: the API page's *Test Request* and *Send* buttons, its method badges and the selected search suggestion now
  reach a contrast of 4.5 : 1 or better; they had white text on a light fill (1.2 to 3.3). Light mode is unchanged.
- New tokens: `--search-hit-active-color` and `--badge-method-bg-get`, `-post`, `-put`, `-patch`, `-delete`. The GET badge
  follows `--badge-method-bg`, which no rule read before; `--method-color-*` still colours the sidebar labels.
- API page: it no longer jumps while it opens (layout shift 0.32 → 0.00). The page says *Loading the API reference…* and
  shows Scalar once it has finished drawing, at most 2 seconds after it starts. New label
  `theme.scalarApiReference.loading`, English and Vietnamese.
- API page: the browser tab shows the document's `info.title`, and the page has a description (`info.summary`, or the first
  paragraph of `info.description`).
- API page: *Body* is a card like *Responses*; the `+` and `−` signs of nested fields sit inside their card. The console
  warning about `showToolbar` is gone, and `configuration.showDeveloperTools` now works.
- Sidebar: pages outside a group, groups inside a group, groups that fold and groups with a page of their own have the
  look of the other rows, on phones too. Only the open page has the green pill. Two-level sidebars look as before.
- *On this page*: the first sub-entry keeps the distance of the others; an entry turns green under the pointer.
- Code blocks use `--code-block-bg` in both modes instead of the syntax theme's own background. Highlighted lines use the
  new token `--code-block-line-highlight-bg`: in light mode they had dark text on dark grey (1.4 : 1).
- The light/dark button is in the navbar on phones and tablets too, right of the search box; before, the only one there was
  in the footer. The site name gives way when the search box grows.
- Search box on tablets (577 to 996px): as wide as on a desktop screen. The shortcut hint used to lie on top of the
  placeholder, and the suggestions could start left of the screen.
- API page: when the Scalar script arrives empty or cut off, coming back to the page loads it again. It used to stay on
  *Loading the API reference…* until a full reload.
- New icon `moon`: in dark mode the light/dark button shows a moon instead of the sun. It also works as
  `sidebar-icon--moon` and in `related:`.
- `@docusaurus/theme-mermaid` is an optional peer dependency. With diagrams on and the package missing, the build stops
  and says what to install. **A project that relied on npm installing it must add it to its own dependencies.**
- `githubUrl` must be a full `http(s)://` address; anything else used to build and give a broken link, and now stops the
  build.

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
