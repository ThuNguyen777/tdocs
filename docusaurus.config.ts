import {relative, sep} from 'node:path';
import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import scalarApiReference from './src/plugins/scalar-api-reference';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

// Docusaurus copies this config into the public main.<hash>.js, so an absolute path here (a bare `require.resolve`)
// publishes the build machine's folders (tests/site-build.test.mjs checks the build for them). A path relative to this
// folder still follows Node's module resolution: a hoisted monorepo node_modules gives '../../node_modules/…', and
// theme-classic resolves customCss against the site folder.
const fromSite = (file: string) => relative(__dirname, file).split(sep).join('/');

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

  customFields: {
    // Placeholder until the consuming project sets its own repository.
    githubUrl: 'https://github.com/',
  },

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
    // JavaScript because of it; a project without diagrams removes this line and the theme below.
    mermaid: true,
  },

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  themes: [
    '@docusaurus/theme-mermaid',
    [
      // Local search (issue 0010): the index is built with the site and searched in the browser,
      // no external service. Only the docs in content/ are indexed.
      // A package name, not require.resolve(): Docusaurus resolves it from this file's folder the same way.
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        indexBlog: false,
        indexPages: false,
        docsDir: 'content',
        docsRouteBasePath: 'docs',
      },
    ],
  ],

  plugins: [
    // API reference (issue 0015): Scalar renders the OpenAPI document on the page the navbar "API" link opens.
    // The template plugin self-hosts Scalar's script and turns off everything that calls Scalar's servers.
    [
      scalarApiReference,
      {
        route: '/api',
        spec: 'openapi/tdocs.yaml',
        // Sidebar row (the URL hash of the group) → icon file in src/icons; drawn like the docs sidebar icons (issue 0016).
        sidebarIcons: {
          'description/introduction': 'home',
          'tag/users': 'user',
          'tag/wallet': 'wallet',
          'tag/websocket': 'websocket',
        },
      },
    ],
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          // Not `docs/`: the project root's `docs/` holds issue files that break MDX compilation.
          path: 'content',
          sidebarPath: './sidebars.ts',
        },
        blog: false,
        theme: {
          // Order is the cascade order in the bundle: fonts, then tokens, then everything reading them.
          customCss: [
            fromSite(require.resolve('@fontsource-variable/inter')),
            fromSite(require.resolve('@fontsource-variable/jetbrains-mono')),
            './src/css/tokens.css',
            // Smaller type sizes for Full HD, tablet and phone screens, under the same token names.
            './src/css/tokens-responsive.css',
            // Dark values of the same token names, applied under html[data-theme='dark'] (issue 0011).
            './src/css/tokens-dark.css',
            './src/css/custom.css',
            './src/css/layout-frame.css',
            './src/css/layout-navbar.css',
            './src/css/layout-search.css',
            './src/css/layout-sidebar.css',
            './src/css/layout-content.css',
            './src/css/layout-diagrams.css',
            './src/css/layout-api.css',
            // Last: its `*::-webkit-scrollbar` rules are meant to reach every scroller, including Scalar's (issue 0031).
            './src/css/layout-scrollbar.css',
          ],
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    // Light and dark (issue 0012): the first visit follows the OS, the sun buttons switch, Docusaurus remembers.
    colorMode: {
      defaultMode: 'light',
      disableSwitch: false,
      respectPrefersColorScheme: true,
    },
    // Mermaid (issue 0028). Colours come from src/css/layout-diagrams.css, not from here: Mermaid parses theme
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
        // Rendered by the local search plugin (issue 0010); styled in src/css/layout-search.css.
        {type: 'search', position: 'right'},
        // Light/dark switch (issue 0012); custom types are registered in src/theme/NavbarItem/ComponentTypes.tsx.
        {type: 'custom-themeIcon', position: 'right'},
        // No avatar on this site (issue 0013). To show one: {type: 'custom-avatar', position: 'right', label: 'N'}.
      ],
    },
    footer: {
      style: 'light',
      // Rendered by src/theme/Footer, which also reads `title`, `tagline` and `customFields.githubUrl`.
      links: sections.map(({label, to}) => ({label, to})),
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
