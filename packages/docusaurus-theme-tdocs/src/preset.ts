/// <reference types="@docusaurus/module-type-aliases" preserve="true" />
/// <reference types="@docusaurus/theme-classic" preserve="true" />
// The one-line setup: `presets: [['docusaurus-theme-tdocs/preset', {...}]]` gives classic (docs, pages, sitemap), Mermaid,
// local search, the theme of this package and — when `api` is set — the self-hosted Scalar API page.
// Classic's own options (docs, blog, pages, sitemap, theme…) pass through unchanged, except `theme.customCss`: it goes to
// that theme so the project's CSS loads after the theme CSS and its token values win (issue 10: a theme's CSS loads
// after classic's customCss).
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import classicModule from '@docusaurus/preset-classic';
import type {Options as ClassicOptions} from '@docusaurus/preset-classic';
import type {LoadContext, PluginConfig, Preset} from '@docusaurus/types';
import {validatePresetOptions, type PresetOptions} from './options.ts';

export type {PresetOptions} from './options.ts';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

type ClassicPreset = (context: LoadContext, options: ClassicOptions) => Preset;
// jiti hands over the CommonJS module; its default export is the preset function.
const classic = ((classicModule as unknown as {default?: unknown}).default ?? classicModule) as ClassicPreset;

export default function presetTdocs(context: LoadContext, options: PresetOptions = {}): Preset {
  validatePresetOptions(options);
  const {search, mermaid = true, api, githubUrl, theme, ...classicOptions} = options;
  const {customCss, ...classicTheme} = (theme ?? {}) as NonNullable<ClassicOptions['theme']>;
  const base = classic(context, {...classicOptions, theme: classicTheme});
  const themes: PluginConfig[] = [
    ...(base.themes ?? []),
    ...(mermaid ? [require.resolve('@docusaurus/theme-mermaid')] : []),
    ...(search === false ? [] : [[require.resolve('@easyops-cn/docusaurus-search-local'), search ?? {}] as PluginConfig]),
    [join(here, 'index.js'), {customCss, githubUrl}] as PluginConfig,
  ];
  const plugins: PluginConfig[] = [
    ...(base.plugins ?? []),
    ...(api ? [[join(here, 'plugins', 'scalar-api-reference', 'index.js'), api] as PluginConfig] : []),
  ];
  return {themes, plugins};
}
