// The theme lives in the package `docusaurus-theme-tdocs` (website/packages/docusaurus-theme-tdocs/) and the example
// site uses it like any other project (story "package-theme-npm", member 20). Static checks on sources and scripts.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const packageDir = join(siteDir, 'packages', 'docusaurus-theme-tdocs');
const packageSrc = join(packageDir, 'src');
const read = (file) => readFileSync(file, 'utf8');
const rel = (from, file) => relative(from, file).split(sep).join('/');

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const CODE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
/** Every module specifier in import / export-from / dynamic import / require. */
const specifiers = (text) => [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);

// ---------------------------------------------------------------- where the files are

test('the site keeps only its own pages in src/', () => {
  assert.deepEqual(readdirSync(join(siteDir, 'src')).sort(), ['pages']);
});

test('the package holds the whole theme layer', () => {
  const count = (dir, pattern) => walk(join(packageSrc, dir)).filter((f) => pattern.test(f)).length;
  assert.deepEqual(
    {
      icons: count('icons', /\.svg$/),
      css: count('css', /\.(css|json)$/),
      images: count('images', /\.webp$/),
      components: count('components', /./),
      theme: count('theme', /./),
      plugin: count('plugins/scalar-api-reference', /\.ts$/),
    },
    {icons: 43, css: 15, images: 1, components: 15, theme: 10, plugin: 3},
  );
});

test('the package has its own manifest and entry points', () => {
  const pkg = JSON.parse(read(join(packageDir, 'package.json')));
  assert.equal(pkg.name, 'docusaurus-theme-tdocs');
  assert.ok(existsSync(join(packageSrc, 'index.ts')), 'src/index.ts (theme plugin) missing');
  assert.ok(existsSync(join(packageSrc, 'preset.ts')), 'src/preset.ts missing');
  assert.equal(pkg.exports['.'], './lib/index.js');
  assert.equal(pkg.exports['./preset'], './lib/preset.js');
});

// ---------------------------------------------------------------- the package stands alone

test('no package source file imports a file outside the package', () => {
  const escapes = walk(packageSrc)
    .filter((file) => CODE.test(file))
    .flatMap((file) =>
      specifiers(read(file))
        .filter((spec) => spec.startsWith('@site/') || (spec.startsWith('.') && !resolve(dirname(file), spec).startsWith(packageSrc)))
        .map((spec) => `${rel(packageSrc, file)} → ${spec}`),
    );
  assert.deepEqual(escapes, []);
});

test('package wrappers reach the original component through @theme-init, never @theme-original', () => {
  const wrong = walk(packageSrc)
    .filter((file) => CODE.test(file) && read(file).includes('@theme-original/'))
    .map((file) => rel(packageSrc, file));
  assert.deepEqual(wrong, []);
});

test('specifiers() reads static, dynamic and require forms (so the checks above cannot pass by missing them)', () => {
  assert.deepEqual(specifiers(`import a from './a';\nexport {b} from "../b";\nconst c = import('./c');\nrequire('./d');`), ['./a', '../b', './c', './d']);
});

// ---------------------------------------------------------------- the site uses the package

test('the site config loads the theme through the package preset, not through ./src/css files', () => {
  const config = read(join(siteDir, 'docusaurus.config.ts'));
  assert.match(config, /['"]docusaurus-theme-tdocs\/preset['"]/);
  assert.doesNotMatch(config, /\.\/src\/(css|plugins)\//);
});

test('the site depends on the package through its folder', () => {
  const pkg = JSON.parse(read(join(siteDir, 'package.json')));
  assert.equal(pkg.dependencies['docusaurus-theme-tdocs'], 'file:packages/docusaurus-theme-tdocs');
});

test('building or starting the site builds the package first', () => {
  const {scripts} = JSON.parse(read(join(siteDir, 'package.json')));
  for (const name of ['build', 'start']) {
    assert.match(scripts[name], /^npm run build:theme && docusaurus /, `${name}: ${scripts[name]}`);
  }
  assert.match(scripts['build:theme'], /packages\/docusaurus-theme-tdocs/);
});
