/// <reference types="@docusaurus/module-type-aliases" preserve="true" />
/// <reference types="@docusaurus/theme-classic" preserve="true" />
// The theme plugin of this package: theme components (getThemePath), the theme CSS (getClientModules), the labels
// (getDefaultCodeTranslationMessages) and the repository link (global data).
// A project usually loads it through the preset (./preset.ts), which also adds classic, search, Mermaid and the API page.
import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {LoadContext, Plugin} from '@docusaurus/types';
import {checkCascadeLayerTargets} from './cascadeLayers.ts';
import {validateThemeOptions} from './options.ts';

export type {ThemeOptions, PresetOptions} from './options.ts';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

/** Cascade order: fonts, then tokens, then everything that reads them; the scrollbar skin last so it reaches Scalar's scrollers too. */
const THEME_CSS = [
  'css/tokens.css',
  // Smaller type sizes for Full HD, tablet and phone screens, under the same token names.
  'css/tokens-responsive.css',
  // Dark values of the same token names, applied under html[data-theme='dark'] (issue 0011).
  'css/tokens-dark.css',
  'css/custom.css',
  'css/layout-frame.css',
  'css/layout-navbar.css',
  'css/layout-search.css',
  'css/layout-sidebar.css',
  'css/layout-content.css',
  'css/layout-diagrams.css',
  'css/layout-api.css',
  'css/layout-scrollbar.css',
];

/** `{id: message}` for a locale from translations/<locale>.json (Docusaurus' code.json shape); none → no labels. */
function labels(locale: string): Record<string, string> {
  const file = join(here, 'translations', `${locale}.json`);
  if (!existsSync(file)) return {};
  const messages = JSON.parse(readFileSync(file, 'utf8')) as Record<string, {message: string}>;
  return Object.fromEntries(Object.entries(messages).map(([id, {message}]) => [id, message]));
}

export default function themeTdocs(context: LoadContext, rawOptions: unknown): Plugin {
  const options = validateThemeOptions(rawOptions);
  checkCascadeLayerTargets(context.siteDir, context.siteConfig.future as Parameters<typeof checkCascadeLayerTargets>[1]);
  const projectCss = options.customCss.map((file) => resolve(context.siteDir, file));
  return {
    name: 'docusaurus-theme-tdocs',
    getThemePath: () => join(here, 'theme'),
    getTypeScriptThemePath: () => join(here, '..', 'src', 'theme'),
    getClientModules: () => [
      require.resolve('@fontsource-variable/inter'),
      require.resolve('@fontsource-variable/jetbrains-mono'),
      ...THEME_CSS.map((file) => join(here, file)),
      ...projectCss,
    ],
    // Read in the browser with usePluginData('docusaurus-theme-tdocs') — theme/Footer and <GitHubButton>.
    async contentLoaded({actions}) {
      actions.setGlobalData({githubUrl: options.githubUrl});
    },
    // Loaded after the search plugin's own labels, so the theme's wording wins; a site's i18n/<locale>/code.json still wins over both.
    getDefaultCodeTranslationMessages: async () => labels(context.i18n.currentLocale),
  };
}
