# docusaurus-theme-tdocs

The TDocs look for [Docusaurus](https://docusaurus.io) 3.10: one set of design tokens drives the docs pages and a
self-hosted [Scalar](https://scalar.com) API page.

- Docs shell: full-width frame, navbar with local search and a light/dark switch (on phones too), footer, sidebar with 43 outline icons,
  right rail with *On this page* and *Related* links, template-drawn scrollbars.
- MDX content blocks, usable without an import: `Callout`, `CardGrid` + `Card`, `Steps` + `Step`, `ButtonRow` + `Button`,
  `GitHubButton`.
- Mermaid diagrams painted in the site colours, in light and dark.
- API page: Scalar loaded on that page only, from your own site (no CDN, no calls to Scalar's servers), its sidebar
  matching the docs sidebar, a working *Test Request* button. A multi-file OpenAPI document stops the build.
- Labels in English and Vietnamese. Nothing on a page is fetched from another origin.

Example site and tests: [github.com/ThuNguyen777/tdocs](https://github.com/ThuNguyen777/tdocs).

## Install

```sh
npm install docusaurus-theme-tdocs @docusaurus/core@3.10.2 @docusaurus/preset-classic@3.10.2 \
  @docusaurus/theme-common@3.10.2 @docusaurus/plugin-content-docs@3.10.2 \
  @docusaurus/faster@3.10.2 react@19.3.0 react-dom@19.3.0
# for Mermaid diagrams, which are on by default (or set `mermaid: false` in the preset):
npm install @docusaurus/theme-mermaid@3.10.2
# only for the API page:
npm install @scalar/docusaurus@0.8.40 @scalar/api-reference@1.69.0
```

The versions are exact on purpose: the theme wraps Docusaurus components that may change in any 3.x release.

## Configure

```ts
// docusaurus.config.ts
import type {Config} from '@docusaurus/types';
import type {PresetOptions} from 'docusaurus-theme-tdocs/preset';

const config: Config = {
  // …title, url, baseUrl…
  future: {v4: true},
  markdown: {format: 'detect', mermaid: true},
  presets: [
    [
      'docusaurus-theme-tdocs/preset',
      {
        docs: {path: 'docs', sidebarPath: './sidebars.ts'},
        blog: false,
        githubUrl: 'https://github.com/your-org/your-repo',
        search: {hashed: true, indexBlog: false, indexPages: false},
        api: {route: '/api', spec: 'openapi/api.yaml', sidebarIcons: {'tag/users': 'user'}},
        theme: {customCss: './src/css/brand.css'},
      } satisfies PresetOptions,
    ],
  ],
  themeConfig: {
    mermaid: {theme: {light: 'base', dark: 'base'}},
    navbar: {title: 'Your docs', items: [{type: 'search', position: 'right'}, {type: 'custom-themeIcon', position: 'right'}]},
  },
};

export default config;
```

| Option | Type | Default | Does |
|---|---|---|---|
| classic options (`docs`, `blog`, `pages`, `sitemap`, `theme`, …) | as `@docusaurus/preset-classic` | classic's | Passed to classic unchanged, except `theme.customCss` |
| `theme.customCss` | path or list of paths | none | Your CSS, loaded **after** the theme CSS so your token values win |
| `githubUrl` | string | none | Repository link in the footer and on `<GitHubButton>`: a full `http(s)://` address; left out or blank: no link |
| `search` | object or `false` | `{}` | Options of `@easyops-cn/docusaurus-search-local`; `false` for no search |
| `mermaid` | boolean | `true` | Mermaid diagrams (adds ~660 KB of JavaScript to every page); needs `@docusaurus/theme-mermaid`, also set `markdown.mermaid` |
| `api` | `{route, spec, sidebarIcons?, configuration?}` | none | The API page. `spec` is one OpenAPI file (bundle multi-file documents first); `sidebarIcons` maps a sidebar row (`tag/<slug>`) to an icon name; `configuration` goes to Scalar |

A wrong option name or type stops the build and names the option. The names are a contract: from 0.1.0 they are only
ever added to, never renamed.

The theme alone (without the preset) is `themes: [['docusaurus-theme-tdocs', {customCss, githubUrl}]]`.

## Rebrand

Override token values in your `theme.customCss` file; never rename a token:

```css
:root {
  --color-brand-600: #1f6feb;
  --sidebar-width-docs: 300px;
}
```

Every token is in [`src/css/tokens.css`](src/css/tokens.css) (dark values in `tokens-dark.css`). Logo, favicon, title
and navbar links stay in your own config and `static/` folder.

## Requirements and traps

| What | Why |
|---|---|
| A `browserslist` in `package.json`, e.g. `{"production": [">0.5%", "not dead", "not op_mini all"]}` | With `future.v4` Docusaurus uses CSS cascade layers. If any target browser lacks them, the CSS minifier rewrites the layers and Infima overrides the theme. The build stops with this message instead |
| `@docusaurus/faster` installed when `future.v4` is on | Docusaurus needs it for the faster bundler |
| A home page (`src/pages/index`) | The navbar logo links to `/`; Docusaurus fails the build on a broken link |
| pnpm 11: `allowBuilds` for `@swc/core`, `core-js`, `vue-demi` in `pnpm-workspace.yaml` | pnpm stops on unapproved install scripts; `false` for all three is enough to build |
| Windows + pnpm: a short checkout path | A 135-character project path failed to build, 39 characters worked |
| After upgrading the theme, run `docusaurus clear` | The build cache keeps stale copies of files under `node_modules` |
| Content Security Policy | Works without `'unsafe-eval'`; keep `'unsafe-inline'` for scripts and styles, and add your API origin to `connect-src` for *Test Request* |

## Sidebar icons

Give a sidebar item `className: 'sidebar-icon--<name>'`, where `<name>` is a file in [`src/icons/`](src/icons/)
(`home`, `book-open`, `code`, `database`, `user`, …). An unknown name draws no icon. Icons are for pages, at any depth; a
group shows none.

## Customising a component

Wrap or replace any theme component the Docusaurus way, e.g.
`npx docusaurus swizzle docusaurus-theme-tdocs Footer --wrap --typescript --danger`, or put a file with the same path in
your `src/theme/` (wrappers import the theme's version from `@theme-original/<Component>`).

## License

MIT © Roy Nguyen
