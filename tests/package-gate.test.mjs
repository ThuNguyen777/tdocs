// The checks behind `npm run package:gate` (scripts/package-gate-lib.mjs). The gate itself installs and builds blank
// sites (minutes, network or npm cache); these tests prove each check can fail, on small fixtures.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkBuild, checkTarballFiles, declaredCustomProperties, runSteps, writeBlankSite} from '../scripts/package-gate-lib.mjs';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const GOOD_FILES = ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'lib/index.js', 'lib/index.d.ts', 'lib/preset.js', 'lib/preset.d.ts', 'src/index.ts', 'src/theme/Footer/index.tsx'];

// ---------------------------------------------------------------- tarball file list

test('tarball: the expected files, with TypeScript sources only under src/, pass', () => {
  assert.deepEqual(checkTarballFiles(GOOD_FILES), []);
});

test('tarball: a missing README or entry point is reported by name', () => {
  assert.deepEqual(checkTarballFiles(GOOD_FILES.filter((f) => f !== 'README.md' && f !== 'lib/preset.js')), ['missing README.md', 'missing lib/preset.js']);
});

test('tarball: a missing CHANGELOG is reported (npm packs it only when "files" names it)', () => {
  assert.deepEqual(checkTarballFiles(GOOD_FILES.filter((f) => f !== 'CHANGELOG.md')), ['missing CHANGELOG.md']);
});

test('tarball: TypeScript source inside lib/ is reported (Docusaurus does not compile .tsx under node_modules)', () => {
  assert.deepEqual(checkTarballFiles([...GOOD_FILES, 'lib/theme/Footer/index.tsx']), ['TypeScript source in lib/: lib/theme/Footer/index.tsx']);
});

test('tarball: tests, scripts or node_modules in the package are reported', () => {
  assert.deepEqual(checkTarballFiles([...GOOD_FILES, 'tests/a.test.mjs', 'scripts/build.mjs', 'node_modules/x/index.js']), [
    'not for publishing: tests/a.test.mjs',
    'not for publishing: scripts/build.mjs',
    'not for publishing: node_modules/x/index.js',
  ]);
});

// ---------------------------------------------------------------- build output

/** A minimal build folder that passes every check under `base`; `tweak(dir)` breaks one thing. */
function fakeBuild(base = '/', tweak = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tdocs-gate-fixture-'));
  const w = (rel, text) => {
    mkdirSync(join(dir, rel, '..'), {recursive: true});
    writeFileSync(join(dir, rel), text);
  };
  w('docs/intro/index.html', '<nav class="theme-doc-toc-desktop"><div>On this page</div></nav>');
  w('assets/css/styles.css', `:root{--color-brand-600:#2c8d5b}@font-face{font-family:"Inter Variable";src:url(${base}assets/fonts/inter.woff2)}`);
  w('assets/fonts/inter.woff2', 'x');
  w('api/index.html', '<div id="api"></div>');
  w('scalar/1.69.0/standalone.js', '/* scalar */');
  w('assets/js/main.js', `load("${base}scalar/1.69.0/standalone.js")`);
  tweak(dir, w);
  return dir;
}

test('build: a complete build under / passes', () => {
  assert.deepEqual(checkBuild(fakeBuild()), []);
});

test('build: a complete build under /sub/ passes when checked with that baseUrl', () => {
  assert.deepEqual(checkBuild(fakeBuild('/sub/'), {baseUrl: '/sub/'}), []);
});

test('build: a page without the theme TOC wrapper is reported', () => {
  const dir = fakeBuild('/', (_, w) => w('docs/intro/index.html', '<nav class="theme-doc-toc-desktop"></nav>'));
  assert.deepEqual(checkBuild(dir), ['docs/intro/index.html: no "On this page" heading (the theme\'s TOC wrapper)']);
});

test('build: CSS without the theme tokens and fonts is reported', () => {
  const dir = fakeBuild('/', (_, w) => w('assets/css/styles.css', ':root{--ifm-color-primary:#3578e5}'));
  assert.deepEqual(checkBuild(dir), ['bundled CSS has no theme tokens', 'bundled CSS has no Inter font']);
});

test('build: a token declared by the package tokens.css but absent from the bundle is reported', () => {
  // Measured 2026-09-29: with tokens.css dropped from the client modules, tokens-dark.css still declares
  // --color-brand-600, so a single-token check passed. Every name the package declares must reach the bundle.
  const dir = fakeBuild();
  assert.deepEqual(checkBuild(dir, {tokenNames: ['--color-brand-600', '--space-4', '--radius-md']}), ['bundled CSS lacks 2 of 3 theme tokens, e.g. --space-4, --radius-md']);
});

test('tokens: declared custom property names are read from a CSS file, each once, uses ignored', () => {
  const css = ':root {\n  --a-b: 1px;\n  --c:var(--a-b);\n}\n@media (x) { :root { --a-b: 2px; } }\n.x { color: var(--d); }';
  assert.deepEqual(declaredCustomProperties(css), ['--a-b', '--c']);
});

test('build: a CSS url() outside baseUrl, or to a missing file, is reported', () => {
  const wrongBase = fakeBuild('/');
  assert.deepEqual(checkBuild(wrongBase, {baseUrl: '/sub/'}).filter((p) => p.startsWith('CSS')), ['CSS url() outside baseUrl /sub/: /assets/fonts/inter.woff2']);
  const missing = fakeBuild('/', (d) => rmSync(join(d, 'assets', 'fonts', 'inter.woff2')));
  assert.deepEqual(checkBuild(missing), ['CSS url() to a missing file: /assets/fonts/inter.woff2']);
});

test('build: a missing API page or Scalar script is reported', () => {
  const dir = fakeBuild('/', (d) => {
    rmSync(join(d, 'api'), {recursive: true});
    rmSync(join(d, 'scalar'), {recursive: true});
  });
  assert.deepEqual(checkBuild(dir), ['missing api/index.html (the API page)', 'missing scalar/<version>/standalone.js']);
});

test('build: the folder the site was built in, named in a bundle, is reported', () => {
  const builtIn = join(tmpdir(), 'somewhere', 'gate-site');
  const dir = fakeBuild('/', (_, w) => w('assets/js/leak.js', JSON.stringify({p: builtIn})));
  const problems = checkBuild(dir, {siteDir: builtIn});
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /^machine path .* in assets[\\/]js[\\/]leak\.js$/);
});

// ---------------------------------------------------------------- step runner

test('steps: all run in order when none fails', async () => {
  const ran = [];
  const done = await runSteps([['a', () => ran.push('a')], ['b', async () => ran.push('b')]]);
  assert.deepEqual([ran, done], [['a', 'b'], ['a', 'b']]);
});

test('steps: the first failure stops the run and names the step; later steps never run', async () => {
  const ran = [];
  await assert.rejects(
    runSteps([
      ['install', () => ran.push('install')],
      ['build', () => {
        throw new Error('Module not found: @docusaurus/theme-mermaid');
      }],
      ['check', () => ran.push('check')],
    ]),
    {message: /^package gate: step "build" failed\nModule not found: @docusaurus\/theme-mermaid$/},
  );
  assert.deepEqual(ran, ['install']);
});

// ---------------------------------------------------------------- blank site

test('blank site: installs the package from the .tgz, keeps a browserslist, and pnpm gets its allowBuilds file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tdocs-gate-blank-'));
  const tgz = join(tmpdir(), 'docusaurus-theme-tdocs-0.1.0.tgz');
  writeBlankSite(join(dir, 'npm'), {tgz, openapi: join(siteDir, 'openapi', 'tdocs.yaml')});
  writeBlankSite(join(dir, 'pnpm'), {tgz, openapi: join(siteDir, 'openapi', 'tdocs.yaml'), manager: 'pnpm'});
  const pkg = JSON.parse(readFileSync(join(dir, 'npm', 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies['docusaurus-theme-tdocs'], `file:${tgz.replaceAll('\\', '/')}`);
  assert.deepEqual(pkg.browserslist.production, ['>0.5%', 'not dead', 'not op_mini all']);
  assert.match(readFileSync(join(dir, 'npm', 'docusaurus.config.ts'), 'utf8'), /'docusaurus-theme-tdocs\/preset'/);
  assert.throws(() => readFileSync(join(dir, 'npm', 'pnpm-workspace.yaml')), {code: 'ENOENT'});
  assert.match(readFileSync(join(dir, 'pnpm', 'pnpm-workspace.yaml'), 'utf8'), /allowBuilds:/);
});

test('blank site: with a version instead of a .tgz (after publishing), the package comes from the registry at that exact version', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tdocs-gate-blank-'));
  writeBlankSite(dir, {version: '0.1.0', openapi: join(siteDir, 'openapi', 'tdocs.yaml')});
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies['docusaurus-theme-tdocs'], '0.1.0');
});

test('blank site: overrides reach npm through package.json and pnpm through pnpm-workspace.yaml', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tdocs-gate-blank-'));
  const openapi = join(siteDir, 'openapi', 'tdocs.yaml');
  writeBlankSite(join(dir, 'npm'), {version: '0.1.0', openapi, overrides: {'@swc/html': '1.16.2'}});
  writeBlankSite(join(dir, 'pnpm'), {version: '0.1.0', openapi, manager: 'pnpm', overrides: {'@swc/html': '1.16.2'}});
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'npm', 'package.json'), 'utf8')).overrides, {'@swc/html': '1.16.2'});
  assert.match(readFileSync(join(dir, 'pnpm', 'pnpm-workspace.yaml'), 'utf8'), /\noverrides:\n  '@swc\/html': 1\.16\.2\n/);
});

test('blank site: without overrides, neither file carries an overrides section', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tdocs-gate-blank-'));
  writeBlankSite(dir, {version: '0.1.0', openapi: join(siteDir, 'openapi', 'tdocs.yaml'), manager: 'pnpm'});
  assert.equal(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).overrides, undefined);
  assert.doesNotMatch(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf8'), /overrides/);
});

test('blank site: neither a .tgz nor a version is refused before anything is written', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'tdocs-gate-blank-')), 'site');
  assert.throws(() => writeBlankSite(dir, {openapi: join(siteDir, 'openapi', 'tdocs.yaml')}), {message: 'writeBlankSite: pass tgz or version'});
  assert.throws(() => readFileSync(join(dir, 'package.json')), {code: 'ENOENT'});
});
