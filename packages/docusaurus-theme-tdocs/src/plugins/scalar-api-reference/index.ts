// Scalar API reference, wrapped (issue 0015). `@scalar/docusaurus` still normalizes and serializes the configuration,
// but two of its behaviours are replaced:
// - it injects a blocking 3.8 MB <script> into <body> of EVERY page (from an unpinned CDN by default); here the
//   script is self-hosted from the pinned npm package and loaded by the route component on the API page only;
// - it can push its own navbar link; here the site config owns every link.
import {copyFileSync, mkdirSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {LoadContext, Plugin} from '@docusaurus/types';
import scalarDocusaurusModule from '@scalar/docusaurus';
import {checkOptions, pageMetadata, readOpenApiDocument, scriptPath, sidebarIconCss, withTemplateDefaults} from './options.ts';

export type {ScalarApiReferenceOptions} from './options.ts';

type AnyPlugin = {
  loadContent?: () => unknown;
  contentLoaded: (args: {content: unknown; actions: {addRoute: (route: Record<string, unknown>) => void}}) => unknown;
};

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// Node's type stripping sees the CommonJS `exports.default`; Docusaurus' loader unwraps it already.
const scalarDocusaurus = ((scalarDocusaurusModule as unknown as {default?: unknown}).default ?? scalarDocusaurusModule) as (
  context: unknown,
  options: unknown,
) => AnyPlugin;

// The package's `exports` hides package.json; its main entry is `<package>/dist/index.js`.
const rendererRoot = dirname(dirname(require.resolve('@scalar/api-reference')));
const rendererVersion: string = JSON.parse(readFileSync(join(rendererRoot, 'package.json'), 'utf8')).version;
const rendererDir = join(rendererRoot, 'dist', 'browser');

export default function scalarApiReference(context: LoadContext, rawOptions: unknown): Plugin {
  const options = checkOptions(rawOptions);
  const {baseUrl} = context.siteConfig;
  const script = scriptPath(baseUrl, rendererVersion);
  const document = readOpenApiDocument(resolve(context.siteDir, options.spec));
  const metadata = pageMetadata(document);
  const configuration: Record<string, unknown> = {...withTemplateDefaults(options.configuration), content: document};
  // Scalar injects `customCss` itself; the project's own CSS goes first, generated icon rules after it.
  const customCss = [configuration.customCss, sidebarIconCss(options.sidebarIcons, join(here, '..', '..', 'icons'))].filter(Boolean).join('\n');
  if (customCss) configuration.customCss = customCss;
  // `cdn` is never used (no injectHtmlTags below) but set anyway, so nothing can fall back to the unpinned CDN URL.
  const inner = scalarDocusaurus(context, {route: options.route, showNavLink: false, cdn: script, configuration});

  return {
    name: 'scalar-api-reference',

    loadContent: inner.loadContent as Plugin['loadContent'],

    async contentLoaded(args) {
      // A theme alias, not a file path: Docusaurus writes the route component's module path into the public bundle, and
      // a file path there named the build machine (and, under pnpm, the store folder). The component ships with the
      // theme of this package (theme/ApiReference), which the preset always loads with this plugin.
      const addRoute = (route: Record<string, unknown>) =>
        args.actions.addRoute({...(route as Parameters<typeof args.actions.addRoute>[0]), component: '@theme/ApiReference', scalarScript: script, ...metadata});
      await inner.contentLoaded({...args, actions: {...args.actions, addRoute}} as Parameters<AnyPlugin['contentLoaded']>[0]);
    },

    async postBuild({outDir}) {
      const target = join(outDir, 'scalar', rendererVersion);
      mkdirSync(target, {recursive: true});
      copyFileSync(join(rendererDir, 'standalone.js'), join(target, 'standalone.js'));
    },

    // `npm start` has no postBuild: serve the same file at the same path from node_modules.
    // Docusaurus merges a returned `devServer` into its dev-server config (core/lib/commands/start/webpack.js); the
    // bundler's Configuration type does not declare that key, hence the cast.
    configureWebpack(_config, isServer) {
      if (isServer) return {};
      const devServer = {static: [{directory: rendererDir, publicPath: script.slice(0, -'standalone.js'.length), watch: false}]};
      return {devServer} as unknown as ReturnType<NonNullable<Plugin['configureWebpack']>>;
    },
  };
}
