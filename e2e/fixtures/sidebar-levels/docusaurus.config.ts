import type {Config} from '@docusaurus/types';
import type {PresetOptions} from 'docusaurus-theme-tdocs/preset';

// A second, tiny site for e2e/sidebar-levels.spec.ts: the sidebar shapes the example site does not use — a page outside
// any group, groups that fold (Docusaurus' default), a group with its own page, and a group inside a group.
const config: Config = {
  title: 'Sidebar levels',
  url: 'https://example.com',
  baseUrl: '/',
  future: {v4: true},
  presets: [
    [
      'docusaurus-theme-tdocs/preset',
      {docs: {path: 'docs', sidebarPath: './sidebars.ts', routeBasePath: '/'}, blog: false, pages: false, search: false, mermaid: false} satisfies PresetOptions,
    ],
  ],
  themeConfig: {navbar: {title: 'Sidebar levels', items: []}},
};

export default config;
