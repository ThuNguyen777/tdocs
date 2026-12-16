// Options of the theme plugin and of the preset. Their names are a contract from version 0.1.0: add, never rename or
// remove. A wrong name or type stops the build with the option's name. Kept free of Docusaurus runtime imports so
// node:test can load it.
import type {Options as ClassicOptions} from '@docusaurus/preset-classic';
import type {ScalarApiReferenceOptions} from './plugins/scalar-api-reference/options.ts';

export type ThemeOptions = {
  /** The project's own CSS files, relative to the site folder. Loaded after the theme CSS, so their token values win. */
  customCss?: string | string[];
  /** Repository link in the footer and on `<GitHubButton>`. Left out or blank: no link. */
  githubUrl?: string;
};

export type NormalizedThemeOptions = {customCss: string[]; githubUrl: string | undefined};

export type PresetOptions = ClassicOptions & {
  /** Repository link in the footer and on `<GitHubButton>`. Left out or blank: no link. */
  githubUrl?: string;
  /** Options of @easyops-cn/docusaurus-search-local; `false` leaves search out. */
  search?: false | Record<string, unknown>;
  /** Mermaid diagrams (~660 KB more JavaScript on every page; needs @docusaurus/theme-mermaid). `false` leaves them out. */
  mermaid?: boolean;
  /** The API page (needs @scalar/docusaurus and @scalar/api-reference installed). Left out: no API page. */
  api?: ScalarApiReferenceOptions;
};

const THEME = 'docusaurus-theme-tdocs';
const PRESET = 'docusaurus-theme-tdocs/preset';
const MERMAID = '@docusaurus/theme-mermaid';
const THEME_KEYS = ['customCss', 'githubUrl'];
const CLASSIC_KEYS = ['debug', 'docs', 'blog', 'pages', 'sitemap', 'svgr', 'theme', 'googleAnalytics', 'gtag', 'googleTagManager'];
const PRESET_KEYS = [...CLASSIC_KEYS, 'githubUrl', 'search', 'mermaid', 'api'];

const isHttpUrl = (value: string): boolean => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Docusaurus adds `id` to the options of every plugin that does not validate them itself. */
function refuseUnknown(label: string, options: Record<string, unknown>, valid: string[]): void {
  const unknown = Object.keys(options).find((key) => key !== 'id' && !valid.includes(key));
  if (unknown !== undefined) throw new Error(`${label}: unknown option "${unknown}". Valid options: ${valid.join(', ')}`);
}

export function validateThemeOptions(raw: unknown): NormalizedThemeOptions {
  const options = raw === undefined ? {} : raw;
  if (!isObject(options)) {
    throw new Error(`${THEME}: options must be an object like {customCss: './src/css/brand.css', githubUrl: 'https://github.com/org/repo'}`);
  }
  refuseUnknown(THEME, options, THEME_KEYS);
  const customCss = options.customCss === undefined ? [] : [options.customCss].flat();
  if (!customCss.every((file) => typeof file === 'string' && file.trim() !== '')) {
    throw new Error(`${THEME}: option \`customCss\` must be a file path or a list of file paths, relative to the site folder`);
  }
  if (options.githubUrl !== undefined && typeof options.githubUrl !== 'string') {
    throw new Error(`${THEME}: option \`githubUrl\` must be a string (the repository URL), or left out for no link`);
  }
  const githubUrl = typeof options.githubUrl === 'string' && options.githubUrl.trim() !== '' ? options.githubUrl.trim() : undefined;
  if (githubUrl !== undefined && !isHttpUrl(githubUrl)) {
    throw new Error(`${THEME}: option \`githubUrl\` must be a full address like https://github.com/org/repo, got "${githubUrl}"`);
  }
  return {customCss: customCss as string[], githubUrl};
}

/** The Mermaid theme, or nothing with `mermaid: false`. It is an optional peer: say what to install when it is missing. */
export function mermaidTheme(enabled: boolean | undefined, resolve: (name: string) => string): string[] {
  if (enabled === false) return [];
  try {
    return [resolve(MERMAID)];
  } catch (error) {
    if ((error as {code?: string}).code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error(`${PRESET}: diagrams need ${MERMAID}. Install it in the same version as @docusaurus/core, or set \`mermaid: false\``);
  }
}

/** Checks the preset's own keys; classic's keys pass through to classic, which checks them itself. */
export function validatePresetOptions(raw: unknown): void {
  const options = raw === undefined ? {} : raw;
  if (!isObject(options)) throw new Error(`${PRESET}: options must be an object`);
  refuseUnknown(PRESET, options, PRESET_KEYS);
  if (options.search !== undefined && options.search !== false && !isObject(options.search)) {
    throw new Error(`${PRESET}: option \`search\` must be \`false\` or an object of @easyops-cn/docusaurus-search-local options`);
  }
  if (options.mermaid !== undefined && typeof options.mermaid !== 'boolean') {
    throw new Error(`${PRESET}: option \`mermaid\` must be true or false`);
  }
  if (options.theme !== undefined && !isObject(options.theme)) throw new Error(`${PRESET}: option \`theme\` must be an object`);
  if (options.api !== undefined) {
    if (!isObject(options.api)) throw new Error(`${PRESET}: option \`api\` must be an object like {route: '/api', spec: 'openapi/api.yaml'}`);
    for (const key of ['route', 'spec']) {
      const value = options.api[key];
      if (typeof value !== 'string' || value.trim() === '') throw new Error(`${PRESET}: \`api.${key}\` must be a non-empty string`);
    }
  }
}
