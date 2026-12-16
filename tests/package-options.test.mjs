// Options of docusaurus-theme-tdocs (story "package-theme-npm", member 30): names are a contract from 0.1.0, wrong
// names or types stop the build with a clear message, project CSS loads after the theme CSS, labels ship with the
// package, and a browserslist that cannot keep cascade layers stops the build.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from './helpers/import-ts.mjs';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const packageDir = join(siteDir, 'packages', 'docusaurus-theme-tdocs');
const SRC = 'packages/docusaurus-theme-tdocs/src';
const {validateThemeOptions, validatePresetOptions, mermaidTheme} = await importTs(`${SRC}/options.ts`);
const {browsersWithoutCascadeLayers, checkCascadeLayerTargets} = await importTs(`${SRC}/cascadeLayers.ts`);
const {default: themeTdocs} = await importTs(`${SRC}/index.ts`);
const {default: presetTdocs} = await importTs(`${SRC}/preset.ts`);

const TEMPLATE_BROWSERS = ['>0.5%', 'not dead', 'not op_mini all'];
const layersOn = {v4: {useCssCascadeLayers: true}};
const context = (overrides = {}) => ({
  siteDir,
  i18n: {currentLocale: 'en'},
  siteConfig: {future: layersOn, baseUrl: '/', themeConfig: {}},
  ...overrides,
});

// ---------------------------------------------------------------- theme options

test('theme options: none at all is valid and means no project CSS and no GitHub link', () => {
  assert.deepEqual(validateThemeOptions(undefined), {customCss: [], githubUrl: undefined});
  assert.deepEqual(validateThemeOptions({}), {customCss: [], githubUrl: undefined});
});

test('theme options: customCss accepts one path or a list, githubUrl a non-blank string (trimmed)', () => {
  assert.deepEqual(validateThemeOptions({customCss: './src/css/brand.css'}).customCss, ['./src/css/brand.css']);
  assert.deepEqual(validateThemeOptions({customCss: ['./a.css', './b.css']}).customCss, ['./a.css', './b.css']);
  assert.equal(validateThemeOptions({githubUrl: '  https://github.com/org/repo '}).githubUrl, 'https://github.com/org/repo');
});

test('theme options: a blank githubUrl means no link rather than an error', () => {
  assert.equal(validateThemeOptions({githubUrl: '   '}).githubUrl, undefined);
});

test('theme options: an unknown name stops the build, naming it and the valid names', () => {
  assert.throws(() => validateThemeOptions({githubURL: 'https://github.com/x'}), {
    message: /docusaurus-theme-tdocs: unknown option "githubURL"\. Valid options: customCss, githubUrl/,
  });
});

test('theme options: customCss of the wrong type stops the build, naming the option', () => {
  assert.throws(() => validateThemeOptions({customCss: 5}), {message: /option `customCss` must be a file path or a list of file paths/});
  assert.throws(() => validateThemeOptions({customCss: ['./a.css', '']}), {message: /option `customCss` must be a file path or a list of file paths/});
});

test('theme options: githubUrl of the wrong type stops the build, naming the option', () => {
  assert.throws(() => validateThemeOptions({githubUrl: 42}), {message: /option `githubUrl` must be a string/});
});

// Issue 2026-12-16-FE-package-peers-readme-audit: without a scheme the browser reads it as a page of the docs site.
test('theme options: a githubUrl that is not an http(s) address stops the build, naming the option and the value', () => {
  for (const githubUrl of ['github.com/org/repo', '/org/repo', 'git@github.com:org/repo.git', 'javascript:alert(1)', 'https://']) {
    assert.throws(() => validateThemeOptions({githubUrl}), (error) => error.message.includes('option `githubUrl`') && error.message.includes(githubUrl), githubUrl);
  }
  assert.equal(validateThemeOptions({githubUrl: 'http://git.example.test:8080/o/r'}).githubUrl, 'http://git.example.test:8080/o/r');
});

test('theme options: options that are not an object stop the build', () => {
  assert.throws(() => validateThemeOptions('https://github.com/x'), {message: /docusaurus-theme-tdocs: options must be an object/});
  assert.throws(() => validateThemeOptions(['./a.css']), {message: /docusaurus-theme-tdocs: options must be an object/});
});

// ---------------------------------------------------------------- preset options

test('preset options: classic keys pass through, the preset keys are known, a typo stops the build', () => {
  assert.doesNotThrow(() => validatePresetOptions({docs: {path: 'content'}, blog: false, theme: {}, pages: {}, sitemap: false, search: false, mermaid: true, githubUrl: 'https://x.y', api: {route: '/api', spec: 'a.yaml'}}));
  assert.throws(() => validatePresetOptions({serach: {}}), {message: /docusaurus-theme-tdocs\/preset: unknown option "serach"\. Valid options: .*\bsearch\b/});
});

test('preset options: search must be false or an object, mermaid a boolean, api an object', () => {
  assert.throws(() => validatePresetOptions({search: true}), {message: /option `search` must be `false` or an object/});
  assert.throws(() => validatePresetOptions({mermaid: 'yes'}), {message: /option `mermaid` must be true or false/});
  assert.throws(() => validatePresetOptions({api: '/api'}), {message: /option `api` must be an object/});
});

test('preset options: api with a missing or blank spec stops the build before the API plugin runs', () => {
  assert.throws(() => validatePresetOptions({api: {route: '/api', spec: ''}}), {message: /`api.spec` must be a non-empty string/});
});

test('preset: no options at all gives classic + Mermaid + search + the theme, and no API page', () => {
  const {themes, plugins} = presetTdocs(context(), {});
  const paths = themes.map((t) => (Array.isArray(t) ? t[0] : t)).map((p) => String(p).replaceAll('\\', '/'));
  assert.ok(paths.some((p) => p.includes('/theme-classic/')), `no classic theme in ${paths}`);
  assert.ok(paths.some((p) => p.includes('/theme-mermaid/')), `no Mermaid in ${paths}`);
  assert.ok(paths.some((p) => p.includes('/docusaurus-search-local/')), `no search in ${paths}`);
  assert.ok(paths.some((p) => /docusaurus-theme-tdocs\/(src|lib)\/index\.js$/.test(p)), `no TDocs theme in ${paths}`);
  assert.equal(plugins.filter((p) => JSON.stringify(p).includes('scalar-api-reference')).length, 0);
});

test('preset: search false and mermaid false leave them out; theme.customCss and githubUrl go to the theme', () => {
  const {themes} = presetTdocs(context(), {search: false, mermaid: false, githubUrl: 'https://github.com/o/r', theme: {customCss: './brand.css'}});
  const flat = JSON.stringify(themes);
  assert.ok(!flat.includes('theme-mermaid') && !flat.includes('search-local'), flat);
  const theme = themes.find((t) => Array.isArray(t) && /docusaurus-theme-tdocs[\\/](src|lib)[\\/]index\.js$/.test(t[0]));
  assert.ok(theme, flat);
  assert.deepEqual(theme[1], {customCss: './brand.css', githubUrl: 'https://github.com/o/r'});
});

const notFound = (name) => Object.assign(new Error(`Cannot find module '${name}'\nRequire stack:\n- preset.js`), {code: 'MODULE_NOT_FOUND'});

test('preset: Mermaid on but not installed stops the build, naming the package and the way out', () => {
  const resolve = (name) => { throw notFound(name); };
  assert.throws(() => mermaidTheme(undefined, resolve), {
    message: /^docusaurus-theme-tdocs\/preset: .*@docusaurus\/theme-mermaid.*`mermaid: false`/,
  });
  assert.throws(() => mermaidTheme(true, resolve), {message: /@docusaurus\/theme-mermaid/});
});

test('preset: with mermaid false the package is not even looked for', () => {
  assert.deepEqual(mermaidTheme(false, (name) => { throw notFound(name); }), []);
});

test('preset: another error while looking for Mermaid is passed on as it is', () => {
  const broken = Object.assign(new Error('Invalid package config'), {code: 'ERR_INVALID_PACKAGE_CONFIG'});
  assert.throws(() => mermaidTheme(true, () => { throw broken; }), (error) => error === broken);
});

test('Mermaid is an optional peer, in the manifest and in the lockfile', () => {
  const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  const locked = JSON.parse(readFileSync(join(siteDir, 'package-lock.json'), 'utf8')).packages['packages/docusaurus-theme-tdocs'];
  assert.equal(manifest.peerDependencies['@docusaurus/theme-mermaid'], '3.10.2');
  assert.deepEqual(manifest.peerDependenciesMeta['@docusaurus/theme-mermaid'], {optional: true});
  assert.deepEqual(locked.peerDependenciesMeta, manifest.peerDependenciesMeta);
});

test('preset: api adds the API plugin with its options', () => {
  const {plugins} = presetTdocs(context(), {api: {route: '/api', spec: 'openapi/a.yaml'}});
  const api = plugins.find((p) => Array.isArray(p) && String(p[0]).includes('scalar-api-reference'));
  assert.deepEqual(api?.[1], {route: '/api', spec: 'openapi/a.yaml'});
});

// ---------------------------------------------------------------- theme plugin

test('project CSS is loaded after every theme CSS file, so its token values win', () => {
  const plugin = themeTdocs(context(), {customCss: ['./src/css/brand.css']});
  const modules = plugin.getClientModules();
  const tokens = modules.findIndex((m) => /tokens\.css$/.test(m));
  const brand = modules.findIndex((m) => /brand\.css$/.test(m));
  assert.ok(tokens >= 0 && brand >= 0, modules.join('\n'));
  assert.equal(brand, modules.length - 1, 'the project file must come last');
  assert.equal(modules[brand], join(siteDir, 'src', 'css', 'brand.css'));
});

test('githubUrl reaches the page through the plugin global data; no option → no link', async () => {
  const data = [];
  const actions = {setGlobalData: (d) => data.push(d)};
  await themeTdocs(context(), {githubUrl: 'https://github.com/o/r'}).contentLoaded({content: undefined, actions});
  await themeTdocs(context(), {}).contentLoaded({content: undefined, actions});
  assert.deepEqual(data, [{githubUrl: 'https://github.com/o/r'}, {githubUrl: undefined}]);
});

test('labels ship with the package: Vietnamese and the English search placeholder, nothing for other locales', async () => {
  const messages = (locale) => themeTdocs(context({i18n: {currentLocale: locale}}), {}).getDefaultCodeTranslationMessages();
  const vi = await messages('vi');
  assert.equal(Object.keys(vi).length, 10);
  assert.equal(vi['theme.docs.toc.title'], 'Trên trang này');
  assert.equal(vi['theme.SearchBar.label'], 'Tìm trong tài liệu…');
  assert.deepEqual(await messages('en'), {'theme.SearchBar.label': 'Search documentation…'});
  assert.deepEqual(await messages('fr'), {});
});

test('the example site no longer carries its own copy of the labels', () => {
  assert.throws(() => readFileSync(join(siteDir, 'i18n', 'vi', 'code.json')), {code: 'ENOENT'});
});

// ---------------------------------------------------------------- browserslist and cascade layers

test('the template browserslist keeps cascade layers in every browser it targets', () => {
  assert.deepEqual(browsersWithoutCascadeLayers(TEMPLATE_BROWSERS), []);
});

test('a browserslist that includes Opera Mini or an old Chrome lists them as without cascade layers', () => {
  assert.deepEqual(browsersWithoutCascadeLayers(['op_mini all']), ['op_mini all']);
  assert.deepEqual(browsersWithoutCascadeLayers(['chrome 90']), ['chrome 90']);
});

test('no browserslist at all means the browserslist defaults, which include browsers without cascade layers', () => {
  assert.ok(browsersWithoutCascadeLayers(undefined).length > 0);
});

// Outside the site: browserslist looks for its config in every folder up from the one given.
test('with cascade layers on and no browserslist, the build stops and says what to add', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tdocs-browserslist-'));
  writeFileSync(join(dir, 'package.json'), '{"name":"x"}');
  assert.throws(() => checkCascadeLayerTargets(dir, layersOn), (error) => {
    assert.match(error.message, /docusaurus-theme-tdocs: this site builds with CSS cascade layers/);
    assert.match(error.message, /"browserslist"/);
    assert.match(error.message, />0\.5%/);
    return true;
  });
});

test('with cascade layers on and the template browserslist, the build goes on', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tdocs-browserslist-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({name: 'x', browserslist: {production: TEMPLATE_BROWSERS}}));
  assert.doesNotThrow(() => checkCascadeLayerTargets(dir, layersOn));
});

test('with cascade layers off, browserslist is not checked', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tdocs-browserslist-'));
  writeFileSync(join(dir, 'package.json'), '{"name":"x"}');
  assert.doesNotThrow(() => checkCascadeLayerTargets(dir, {v4: {useCssCascadeLayers: false}}));
  assert.doesNotThrow(() => checkCascadeLayerTargets(dir, undefined));
});

// ---------------------------------------------------------------- package manifest

test('the CHANGELOG has an entry for the version in package.json', () => {
  const {version} = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  const headings = readFileSync(join(packageDir, 'CHANGELOG.md'), 'utf8').split('\n').filter((line) => line.startsWith('## '));
  assert.ok(headings.some((line) => line.split(' ')[1] === version), `no "## ${version}" heading in CHANGELOG.md: ${headings.join(' | ')}`);
});

test('the manifest carries name, version, licence, author, repository and the files to publish', () => {
  const pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'docusaurus-theme-tdocs');
  assert.equal(pkg.version, '0.2.0');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.author, 'Roy Nguyen');
  assert.equal(pkg.private, undefined);
  assert.deepEqual(pkg.repository, {type: 'git', url: 'git+https://github.com/ThuNguyen777/tdocs.git', directory: 'packages/docusaurus-theme-tdocs'});
  assert.deepEqual(pkg.files, ['lib', 'src', 'CHANGELOG.md']);
  assert.match(readFileSync(join(packageDir, 'LICENSE'), 'utf8'), /MIT License[\s\S]*Copyright \(c\) 2026 Roy Nguyen/);
  assert.match(readFileSync(join(packageDir, 'README.md'), 'utf8'), /docusaurus-theme-tdocs\/preset/);
});

// ---------------------------------------------------------------- option types for projects using TypeScript

const require = createRequire(import.meta.url);
const tsc = require.resolve('typescript/bin/tsc');
function typecheck(name, body) {
  const dir = join(siteDir, 'tests', 'fixtures', 'package-options-types');
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, `${name}.ts`), `import type {PresetOptions} from 'docusaurus-theme-tdocs/preset';\nexport const options = ${body} satisfies PresetOptions;\n`);
  const tsconfig = join(dir, `tsconfig.${name}.json`);
  writeFileSync(tsconfig, JSON.stringify({extends: '../../../tsconfig.json', include: [`${name}.ts`], exclude: [], compilerOptions: {noEmit: true}}));
  return spawnSync(process.execPath, [tsc, '-p', tsconfig], {encoding: 'utf8', cwd: dirname(tsconfig)});
}

test('TypeScript accepts well-typed preset options', () => {
  const run = typecheck('valid', `{docs: {path: 'content'}, blog: false, githubUrl: 'https://github.com/o/r', search: {hashed: true}, mermaid: false, api: {route: '/api', spec: 'openapi/a.yaml', sidebarIcons: {'tag/users': 'user'}}, theme: {customCss: './brand.css'}}`);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('TypeScript rejects an API route that is not a string', () => {
  const run = typecheck('invalid-route', `{api: {route: 42, spec: 'openapi/a.yaml'}}`);
  assert.notEqual(run.status, 0);
  // The exact error on the exact option — not any failure (a broken fixture also exits non-zero).
  assert.match(run.stdout, /invalid-route\.ts\(\d+,\d+\): error TS2322: Type 'number' is not assignable to type 'string'/);
});
