// Issue 0016: the API page wears the template look — Scalar defaults of the template, generated sidebar icon CSS,
// and the `--scalar-*` → token map in src/css/layout-api.css. Runs on source files; no build needed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from './helpers/import-ts.mjs';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const iconDir = join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'icons');
const layoutApi = readFileSync(join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'css', 'layout-api.css'), 'utf8');

const {withTemplateDefaults, sidebarIconCss, checkOptions} = await importTs('packages/docusaurus-theme-tdocs/src/plugins/scalar-api-reference/options.ts');
const {default: scalarApiReference} = await importTs('packages/docusaurus-theme-tdocs/src/plugins/scalar-api-reference/index.ts');

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// ---------------------------------------------------------------- template look defaults (M5, M6)

test('M6: sidebar search, models, download link and developer tools are off by default', () => {
  const c = withTemplateDefaults(undefined);
  assert.equal(c.hideSearch, true);
  assert.equal(c.hideModels, true);
  assert.equal(c.documentDownloadType, 'none');
  assert.equal(c.showDeveloperTools, 'never');
});

// `showToolbar` is the old name of `showDeveloperTools`. Scalar 1.69.0 warns in the console when it gets one and lets it
// overwrite the new name, so sending both also switched off a project's own `showDeveloperTools`.
test('the deprecated showToolbar is not sent, and a project can switch the developer tools on', () => {
  assert.equal('showToolbar' in withTemplateDefaults(undefined), false);
  const c = withTemplateDefaults({showDeveloperTools: 'always'});
  assert.equal(c.showDeveloperTools, 'always');
  assert.equal('showToolbar' in c, false);
});

test('M5: code samples keep exactly curl, fetch, requests and Go native, curl first', () => {
  const c = withTemplateDefaults(undefined);
  assert.deepEqual(c.defaultHttpClient, {targetKey: 'shell', clientKey: 'curl'});
  assert.deepEqual(c.hiddenClients.shell, ['wget', 'httpie']);
  assert.deepEqual(c.hiddenClients.js, ['axios', 'ofetch', 'jquery', 'xhr']);
  assert.deepEqual(c.hiddenClients.python, ['python3', 'aiohttp', 'httpx_sync', 'httpx_async']);
  assert.equal(c.hiddenClients.go, undefined, 'Go has one client and must stay visible');
  for (const target of ['c', 'csharp', 'java', 'node', 'php', 'ruby', 'rust', 'swift', 'http', 'powershell']) {
    assert.equal(c.hiddenClients[target], true, `${target} should be hidden`);
  }
});

test('the title keeps the operation summary (path titles also rewrite the sidebar — notes 0016, step S1)', () => {
  assert.notEqual(withTemplateDefaults(undefined).operationTitleSource, 'path');
});

test('a project replacing hiddenClients replaces the whole list', () => {
  assert.deepEqual(withTemplateDefaults({hiddenClients: []}).hiddenClients, []);
});

// ---------------------------------------------------------------- sidebar icons (Q3, R5)

const svgBase64 = (name) => readFileSync(join(iconDir, `${name}.svg`)).toString('base64');

test('no icon map → no CSS', () => {
  assert.equal(sidebarIconCss(undefined, iconDir), '');
  assert.equal(sidebarIconCss({}, iconDir), '');
});

test('each entry targets the sidebar row whose id ends with the key and masks it with that icon file', () => {
  const css = sidebarIconCss({'tag/users': 'user', 'description/introduction': 'home'}, iconDir);
  assert.match(css, /li\[data-sidebar-id\$="\/tag\/users"\]/);
  assert.match(css, /li\[data-sidebar-id\$="\/description\/introduction"\]/);
  assert.ok(css.includes(`data:image/svg+xml;base64,${svgBase64('user')}`));
  assert.ok(css.includes(`data:image/svg+xml;base64,${svgBase64('home')}`));
});

test('generated rules carry the three-class prefix that beats Scalar utilities', () => {
  const css = sidebarIconCss({'tag/users': 'user'}, iconDir);
  assert.match(css, /^\.scalar-app\.scalar-api-reference li\[/m);
  // a group row is li > div > a, an operation row li > a: both must be matched (`li > :is(a, div > a)` matches neither)
  assert.match(css, /\] > a::before, [^{]+\] > div > a::before \{/);
});

test('an icon that is not in the pack fails naming the icon', () => {
  assert.throws(() => sidebarIconCss({'tag/users': 'usr'}, iconDir), /Unknown icon "usr"/);
});

test('an icon name that walks out of the icon folder is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'icons-0016-'));
  writeFileSync(join(dir, 'ok.svg'), '<svg/>');
  assert.throws(() => sidebarIconCss({'tag/a': '../ok'}, join(dir, 'sub')), /Unknown icon "\.\.\/ok"/);
});

test('a key with characters that could break out of the CSS selector is refused', () => {
  assert.throws(() => sidebarIconCss({'tag/"] body {': 'user'}, iconDir), /sidebar id/);
});

test('an empty key is refused', () => {
  assert.throws(() => sidebarIconCss({'': 'user'}, iconDir), /sidebar id/);
});

test('a non-string icon value is refused', () => {
  assert.throws(() => sidebarIconCss({'tag/users': 42}, iconDir), /Unknown icon/);
});

test('an icon map that is not an object is refused', () => {
  assert.throws(() => sidebarIconCss(['user'], iconDir), /`sidebarIcons`/);
  assert.throws(() => sidebarIconCss('user', iconDir), /`sidebarIcons`/);
});

test('checkOptions refuses a sidebarIcons value that is not an object', () => {
  assert.throws(() => checkOptions({route: '/api', spec: 'a.yaml', sidebarIcons: 'user'}), /`sidebarIcons`/);
});

// ---------------------------------------------------------------- plugin wiring

const scratch = mkdtempSync(join(tmpdir(), 'scalar-0016-'));
writeFileSync(join(scratch, 'api.yaml'), 'openapi: 3.1.0\ninfo:\n  title: T\n  version: v1\npaths: {}\n');
const context = {siteDir: scratch, baseUrl: '/', siteConfig: {baseUrl: '/', themeConfig: {navbar: {items: []}}}};

async function configurationOf(options) {
  const plugin = scalarApiReference(context, {route: '/api', spec: 'api.yaml', ...options});
  const routes = [];
  await plugin.contentLoaded({content: await plugin.loadContent(), actions: {addRoute: (r) => routes.push(r)}});
  return JSON.parse(routes[0].configuration);
}

test('icon CSS reaches Scalar through customCss', async () => {
  const c = await configurationOf({sidebarIcons: {'tag/users': 'user'}});
  assert.match(c.customCss, /data-sidebar-id\$="\/tag\/users"/);
});

test('a project customCss is kept in front of the icon CSS', async () => {
  const c = await configurationOf({sidebarIcons: {'tag/users': 'user'}, configuration: {customCss: '.x { color: red }'}});
  assert.ok(c.customCss.startsWith('.x { color: red }'));
  assert.match(c.customCss, /tag\/users/);
});

test('no icons and no project CSS → no customCss key at all', async () => {
  const c = await configurationOf({});
  assert.equal(c.customCss, undefined);
});

test('E1 build stop: an unknown icon in the site config stops the plugin', () => {
  assert.throws(() => scalarApiReference(context, {route: '/api', spec: 'api.yaml', sidebarIcons: {'tag/users': 'nope'}}), /Unknown icon "nope"/);
});

// ---------------------------------------------------------------- the variable map (A10, R1, R2)

test('A10 + R1: every --scalar-* declared in layout-api.css is exactly one var(--token)', () => {
  const declarations = [...stripComments(layoutApi).matchAll(/(--scalar-[\w-]+)\s*:\s*([^;}]+)/g)].map((m) => [m[1], m[2].trim()]);
  assert.ok(declarations.length >= 30, `only ${declarations.length} --scalar-* declarations — map missing?`);
  const offenders = declarations.filter(([, value]) => !/^var\(--(?!scalar-)[\w-]+\)$/.test(value)).map(([name, value]) => `${name}: ${value}`);
  assert.deepEqual(offenders, []);
});

test('A10: the map covers the colours, fonts and sidebar variables Scalar paints with', () => {
  const declared = new Set([...stripComments(layoutApi).matchAll(/(--scalar-[\w-]+)\s*:/g)].map((m) => m[1]));
  const required = [
    '--scalar-font', '--scalar-font-code',
    '--scalar-color-1', '--scalar-color-2', '--scalar-color-3', '--scalar-color-accent',
    '--scalar-background-1', '--scalar-background-2', '--scalar-background-3', '--scalar-border-color',
    '--scalar-sidebar-background-1', '--scalar-sidebar-color-1', '--scalar-sidebar-color-active',
    '--scalar-sidebar-item-active-background', '--scalar-sidebar-width',
    '--scalar-color-green', '--scalar-color-blue', '--scalar-color-orange', '--scalar-color-red',
    '--scalar-heading-1', '--scalar-paragraph', '--scalar-small', '--scalar-radius', '--scalar-radius-lg',
  ];
  assert.deepEqual(required.filter((name) => !declared.has(name)), []);
});

test('R2: layout-api.css names the Scalar version it was checked against, and it is the installed one', () => {
  const pkg = JSON.parse(readFileSync(join(siteDir, 'package.json'), 'utf8'));
  const header = layoutApi.slice(0, layoutApi.indexOf('*/'));
  assert.ok(header.includes(`@scalar/api-reference ${pkg.dependencies['@scalar/api-reference']}`), header);
});

test('R5: the template CSS never names a TDocs tag or endpoint', () => {
  const css = stripComments(layoutApi);
  assert.doesNotMatch(css, /tag\/(users|wallet|websocket)|tdocs/i);
});

// User 2026-09-17: the template stays out of betting — no matches or bets group, path or icon, ever again.
test('the sample API document and its sidebar icons have no matches or bets', () => {
  const spec = readFileSync(join(siteDir, 'openapi', 'tdocs.yaml'), 'utf8');
  const config = readFileSync(join(siteDir, 'docusaurus.config.ts'), 'utf8');
  const icons = /sidebarIcons:\s*\{([^}]*)\}/.exec(config);
  assert.ok(icons, 'docusaurus.config.ts has no sidebarIcons map');
  const banned = /\bmatch(es)?\b|\bbet(s|ting)?\b/i;
  assert.doesNotMatch(spec, banned);
  assert.doesNotMatch(icons[1], banned);
});

test('every icon referenced by the site config exists in the pack', () => {
  const config = readFileSync(join(siteDir, 'docusaurus.config.ts'), 'utf8');
  const block = /sidebarIcons:\s*\{([^}]*)\}/.exec(config);
  assert.ok(block, 'docusaurus.config.ts has no sidebarIcons map');
  const names = [...block[1].matchAll(/:\s*'([\w-]+)'/g)].map((m) => m[1]);
  const pack = new Set(readdirSync(iconDir).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)));
  assert.ok(names.length >= 4, `expected icons for Introduction + 3 groups, found ${names.length}`);
  assert.deepEqual(names.filter((n) => !pack.has(n)), []);
});
