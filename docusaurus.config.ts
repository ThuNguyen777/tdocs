import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import type {PresetOptions} from 'docusaurus-theme-tdocs/preset';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)
// Docusaurus copies this config into the public main.<hash>.js: never put an absolute path in it (a bare
// `require.resolve`) — it publishes the build machine's folders (tests/site-build.test.mjs checks the build for them).

const title = 'TDocs';
const tagline = 'Build. Integrate. Scale.';

// Navbar and footer show the same links in the same order.
// `activeBase` is a regex on the pathname, unanchored so it still matches under a non-root `baseUrl`.
// It lights a link on every page of its group, not only on the link's target page.
const sections = [
  {label: 'Docs', to: '/docs/getting-started/introduction', activeBase: '/docs/getting-started/'},
  {label: 'API', to: '/api', activeBase: '/api/?$'},
  {label: 'Architecture', to: '/docs/architecture/system-overview', activeBase: '/docs/architecture/'},
  {label: 'Database', to: '/docs/database/schema-overview', activeBase: '/docs/database/'},
  {label: 'Workflows', to: '/docs/workflows/user-flow', activeBase: '/docs/workflows/'},
  {label: 'Guides', to: '/guides', activeBase: '/guides/?$'},
];

const config: Config = {
  title,
  tagline,
  favicon: 'img/favicon.svg',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  url: 'https://example.com',
  baseUrl: '/',

  onBrokenLinks: 'throw',

  markdown: {
    // `.md` files are plain Markdown and `.mdx` files are MDX. Markdown written for GitHub (`<24h`, `<http://…>`)
    // is a syntax error in MDX, so reading every file as MDX stops the build on an adopting project's existing docs.
    format: 'detect',
    // ```mermaid blocks are drawn as diagrams (issue 0028), in .md and .mdx alike. Every page loads ~667 KB more
    // JavaScript because of it; a project without diagrams removes this line and sets `mermaid: false` in the preset.
    mermaid: true,
  },

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      // The template look, from the package in packages/docusaurus-theme-tdocs (installed like any project would):
      // classic docs, the TDocs theme and its CSS, Mermaid diagrams (issue 0028), local search (issue 0010) and the
      // self-hosted Scalar API page (issue 0015).
      'docusaurus-theme-tdocs/preset',
      {
        docs: {
          // Not `docs/`: in the template's own repository `docs/` holds issue files that break MDX compilation.
          path: 'content',
          sidebarPath: './sidebars.ts',
        },
        blog: false,
        // Footer and <GitHubButton> link. Placeholder until the consuming project sets its own repository; leave out for no link.
        githubUrl: 'https://github.com/',
        // Built with the site and searched in the browser, no external service. Only the docs in content/ are indexed.
        search: {hashed: true, indexBlog: false, indexPages: false, docsDir: 'content', docsRouteBasePath: 'docs'},
        api: {
          route: '/api',
          spec: 'openapi/tdocs.yaml',
          // Sidebar row (the URL hash of the group) → icon file of the theme's pack (issue 0016).
          sidebarIcons: {
            'description/introduction': 'home',
            'tag/users': 'user',
            'tag/wallet': 'wallet',
            'tag/websocket': 'websocket',
          },
        },
      } satisfies PresetOptions,
    ],
  ],

  themeConfig: {
    // Light and dark (issue 0012): the first visit follows the OS, the sun/moon buttons switch, Docusaurus remembers.
    colorMode: {
      defaultMode: 'light',
      disableSwitch: false,
      respectPrefersColorScheme: true,
    },
    // Mermaid (issue 0028). Colours come from the theme (css/layout-diagrams.css), not from here: Mermaid parses theme
    // variables as colour values and refuses `var(--token)` ("Unsupported color format", diagrams disappear).
    // `base` in both modes, because Mermaid 12.0.0 silently renders nothing for a state diagram under its `dark`
    // theme. The font is a variable: Mermaid measures the labels with it, so the boxes fit the real text.
    mermaid: {
      theme: {light: 'base', dark: 'base'},
      options: {fontFamily: 'var(--diagram-font)', themeVariables: {fontFamily: 'var(--diagram-font)'}},
    },
    navbar: {
      title,
      logo: {
        alt: 'Logo',
        src: 'img/logo.svg',
      },
      items: [
        ...sections.map(({label, to, activeBase}) => ({label, to, activeBaseRegex: activeBase, position: 'left' as const})),
        // Rendered by the local search plugin (issue 0010); styled by the theme (css/layout-search.css).
        {type: 'search', position: 'right'},
        // Light/dark switch (issue 0012); custom types are registered by the theme (theme/NavbarItem/ComponentTypes.tsx).
        {type: 'custom-themeIcon', position: 'right'},
        // No avatar on this site (issue 0013). To show one: {type: 'custom-avatar', position: 'right', label: 'N'}.
      ],
    },
    footer: {
      style: 'light',
      // Rendered by the theme (theme/Footer), which also reads `title`, `tagline` and the preset's `githubUrl`.
      links: sections.map(({label, to}) => ({label, to})),
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
