// Static checks on the built site and the package manifest (issue 0002).
// Run after `npm run build`: every build/ assertion reads the real output, not the source.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const buildDir = join(siteDir, 'build');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function requireBuild() {
  assert.ok(existsSync(join(buildDir, 'index.html')), 'build/index.html missing — run `npm run build` first');
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

// A1: the content folder is built.
test('build output has the placeholder Introduction page', () => {
  requireBuild();
  assert.ok(existsSync(join(buildDir, 'docs', 'getting-started', 'introduction', 'index.html')));
});

// A5 + R4: pinned versions, and the lockfile actually installs them.
test('core packages are pinned to exact versions', () => {
  const pkg = readJson(join(siteDir, 'package.json'));
  const pinned = {
    '@docusaurus/core': pkg.dependencies['@docusaurus/core'],
    '@docusaurus/preset-classic': pkg.dependencies['@docusaurus/preset-classic'],
    react: pkg.dependencies.react,
    'react-dom': pkg.dependencies['react-dom'],
  };
  assert.deepEqual(pinned, {
    '@docusaurus/core': '3.10.2',
    '@docusaurus/preset-classic': '3.10.2',
    react: '19.3.0',
    'react-dom': '19.3.0',
  });
});

/** A dependency on a package kept in this repository's packages/ folder (the theme package), not a registry version. */
const LOCAL_PACKAGE = /^file:packages\/[\w.-]+$/;

test('no dependency uses a version range (a local packages/ folder is the one exception)', () => {
  const pkg = readJson(join(siteDir, 'package.json'));
  const ranged = Object.entries({...pkg.dependencies, ...pkg.devDependencies})
    .filter(([, version]) => !/^\d+\.\d+\.\d+$/.test(version) && !LOCAL_PACKAGE.test(version))
    .map(([name, version]) => `${name}@${version}`);
  assert.deepEqual(ranged, []);
});

test('the theme package pins exact versions too', () => {
  const pkg = readJson(join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'package.json'));
  const ranged = Object.entries({...pkg.dependencies, ...pkg.peerDependencies, ...pkg.devDependencies})
    .filter(([, version]) => !/^\d+\.\d+\.\d+$/.test(version))
    .map(([name, version]) => `${name}@${version}`);
  assert.deepEqual(ranged, []);
});

test('lockfile resolves every direct dependency to the pinned version, and the local package to its folder', () => {
  const pkg = readJson(join(siteDir, 'package.json'));
  const lock = readJson(join(siteDir, 'package-lock.json'));
  const drift = Object.entries({...pkg.dependencies, ...pkg.devDependencies})
    .filter(([name, version]) => {
      const entry = lock.packages[`node_modules/${name}`];
      if (LOCAL_PACKAGE.test(version)) return !(entry?.link === true && entry.resolved === version.slice('file:'.length));
      return entry?.version !== version;
    })
    .map(([name, version]) => `${name}: package.json ${version}, lock ${JSON.stringify(lock.packages[`node_modules/${name}`])}`);
  assert.deepEqual(drift, []);
});

// ---------------------------------------------------------------- overrides (hardening 2026-09-29)

// `overrides` lifts vulnerable transitive packages to fixed versions (npm audit 42 → 0). Two ways it can silently stop
// working: a range typed into it, and a lockfile left behind — measured: with a stale lock `npm ci` still installs,
// while `npm audit` keeps reading the old version. When to drop each entry: README › Dependency overrides.

/** [{scope, name, version}] from npm's overrides object; `{"pkg": {".": "1.0.0"}}` overrides pkg itself. */
function flattenOverrides(overrides, scope = []) {
  return Object.entries(overrides ?? {}).flatMap(([key, value]) => {
    if (typeof value === 'string') return key === '.' ? [{scope: scope.slice(0, -1), name: scope.at(-1), version: value}] : [{scope, name: key, version: value}];
    return flattenOverrides(value, [...scope, key]);
  });
}

/** The lockfile entry Node would load for `name` when required from the package installed at `from` ('' = the site). */
function resolveInLock(lock, from, name) {
  let dir = from;
  for (;;) {
    const key = `${dir ? `${dir}/` : ''}node_modules/${name}`;
    if (lock.packages[key]) return {key, ...lock.packages[key]};
    if (!dir) return undefined;
    const cut = dir.lastIndexOf('node_modules/');
    dir = cut <= 0 ? '' : dir.slice(0, cut - 1);
  }
}

const installsOf = (lock, name) => Object.keys(lock.packages).filter((key) => key === `node_modules/${name}` || key.endsWith(`/node_modules/${name}`));

/** Overrides whose package (or, for a scoped one, whose parent) is no longer installed: dead weight after an upgrade. */
function unusedOverrides(overrides, lock) {
  return flattenOverrides(overrides)
    .filter(({scope, name}) => installsOf(lock, scope.length ? scope.at(-1) : name).length === 0)
    .map(({scope, name}) => [...scope, name].join(' > '));
}

/** Every lockfile entry an override governs that does not carry the overridden version. */
function overrideDrift(overrides, lock) {
  const installs = (name) => installsOf(lock, name);
  return flattenOverrides(overrides).flatMap(({scope, name, version}) => {
    const governed = scope.length === 0
      ? installs(name).map((key) => ({key, ...lock.packages[key]}))
      : installs(scope.at(-1)).map((parent) => resolveInLock(lock, parent, name) ?? {key: `${parent} → ${name}`, version: 'missing'});
    return governed.filter((entry) => entry.version !== version).map((entry) => `${entry.key}: lock ${entry.version}, override ${version}`);
  });
}

test('flattenOverrides reads global, scoped and "." entries', () => {
  assert.deepEqual(flattenOverrides({a: '1.0.0', b: {c: '2.0.0', '.': '3.0.0'}}), [
    {scope: [], name: 'a', version: '1.0.0'},
    {scope: ['b'], name: 'c', version: '2.0.0'},
    {scope: [], name: 'b', version: '3.0.0'},
  ]);
  assert.deepEqual(flattenOverrides(undefined), []);
});

test('resolveInLock prefers the nested copy, then walks up to the hoisted one', () => {
  const lock = {packages: {'node_modules/x': {version: '1.0.0'}, 'node_modules/p/node_modules/x': {version: '2.0.0'}, 'node_modules/q': {}}};
  assert.equal(resolveInLock(lock, 'node_modules/p', 'x').version, '2.0.0');
  assert.equal(resolveInLock(lock, 'node_modules/q', 'x').version, '1.0.0');
  assert.equal(resolveInLock(lock, 'node_modules/q', 'missing'), undefined);
});

test('overrideDrift names a stale nested copy under a global override, and a scoped one resolving to the wrong version', () => {
  const lock = {
    packages: {
      'node_modules/undici': {version: '7.29.1'},
      'node_modules/@scalar/json-magic/node_modules/undici': {version: '7.24.4'},
      'node_modules/sockjs': {version: '0.3.24'},
      'node_modules/uuid': {version: '8.3.2'},
    },
  };
  assert.deepEqual(overrideDrift({undici: '7.29.1', sockjs: {uuid: '11.1.1'}}, lock), [
    'node_modules/@scalar/json-magic/node_modules/undici: lock 7.24.4, override 7.29.1',
    'node_modules/uuid: lock 8.3.2, override 11.1.1',
  ]);
});

test('unusedOverrides names an override whose package, or scoped parent, is not installed', () => {
  const lock = {packages: {'node_modules/undici': {version: '7.29.1'}}};
  assert.deepEqual(unusedOverrides({undici: '7.29.1', 'lodash-es': '4.18.1', sockjs: {uuid: '11.1.1'}}, lock), ['lodash-es', 'sockjs > uuid']);
});

test('every override still applies to an installed package', () => {
  const pkg = readJson(join(siteDir, 'package.json'));
  const lock = readJson(join(siteDir, 'package-lock.json'));
  assert.deepEqual(unusedOverrides(pkg.overrides, lock), []);
});

test('every override pins an exact version', () => {
  const pkg = readJson(join(siteDir, 'package.json'));
  const ranged = flattenOverrides(pkg.overrides)
    .filter(({version}) => !/^\d+\.\d+\.\d+$/.test(version))
    .map(({scope, name, version}) => `${[...scope, name].join(' > ')}@${version}`);
  assert.deepEqual(ranged, []);
});

test('the lockfile carries the overridden version everywhere an override applies', () => {
  const pkg = readJson(join(siteDir, 'package.json'));
  const lock = readJson(join(siteDir, 'package-lock.json'));
  assert.ok(flattenOverrides(pkg.overrides).length > 0, 'no overrides left: drop these tests with the README section');
  assert.deepEqual(overrideDrift(pkg.overrides, lock), []);
});

// A7 + M6: scaffold sample content is gone.
test('scaffold sample content is removed', () => {
  const left = ['blog', 'docs', 'src/components/HomepageFeatures', 'src/pages/markdown-page.mdx']
    .filter((path) => existsSync(join(siteDir, path)));
  assert.deepEqual(left, []);
});

// Risk G2: self-hosted fonts listed in customCss reach the bundle, and every font file they point at exists.
test('bundled CSS declares both variable font families', () => {
  requireBuild();
  const css = walk(join(buildDir, 'assets', 'css')).map((file) => readFileSync(file, 'utf8')).join('\n');
  const families = new Set([...css.matchAll(/font-family:\s*["']?([^;"'}]+)["']?/g)].map((m) => m[1].trim()));
  assert.ok(families.has('Inter Variable'), 'no @font-face for Inter Variable');
  assert.ok(families.has('JetBrains Mono Variable'), 'no @font-face for JetBrains Mono Variable');
});

test('every url() in the bundled CSS points at a file that exists in build/', () => {
  requireBuild();
  const css = walk(join(buildDir, 'assets', 'css')).map((file) => readFileSync(file, 'utf8')).join('\n');
  const urls = [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]).filter((url) => !url.startsWith('data:'));
  assert.ok(urls.length > 0, 'expected font files referenced by url()');
  const missing = urls.filter((url) => !existsSync(join(buildDir, url.split(/[?#]/)[0])));
  assert.deepEqual(missing, []);
});

// ---------------------------------------------------------------- no machine path in the public build

// The public build must not name the machine that built it. Docusaurus writes the site config and every route
// component's module path into main.<hash>.js, so an absolute path in the config (`require.resolve(...)`) or in a
// plugin's `addRoute({component})` ships the builder's folders (C:\Users\<name>\…) to every visitor. Folders above
// the site count too: in a monorepo a hoisted node_modules path names the repository root, not the site.
const backslash = String.fromCharCode(92);

/** The site folder itself, and every folder above it that is at least two levels below the root, in the three
 * spellings a bundle can carry: forward slashes, backslashes, and JSON-escaped backslashes. Lower-cased: Windows paths
 * ignore case. A site one level below the root (C:\site) still yields its own path, so the scan is never empty. */
function machinePaths(dir) {
  const parts = dir.split(/[\\/]+/).filter(Boolean);
  const drive = /^[A-Za-z]:$/.test(parts[0]) ? parts.shift() : '';
  const needles = new Set();
  for (let n = parts.length; n >= Math.min(2, parts.length) && n > 0; n--) {
    const segments = parts.slice(0, n);
    const back = drive + backslash + segments.join(backslash);
    for (const spelling of [`${drive}/${segments.join('/')}`, back, back.split(backslash).join(backslash + backslash)]) {
      needles.add(spelling.toLowerCase());
    }
  }
  return [...needles];
}

test('machinePaths lists the folder and its ancestors down to two levels below the root, in every spelling', () => {
  const b = backslash;
  assert.deepEqual(machinePaths(`C:${b}Users${b}dev${b}site`).sort(), [
    'c:/users/dev',
    'c:/users/dev/site',
    `c:${b}users${b}dev`,
    `c:${b}users${b}dev${b}site`,
    `c:${b}${b}users${b}${b}dev`,
    `c:${b}${b}users${b}${b}dev${b}${b}site`,
  ].sort());
  assert.deepEqual(machinePaths('/home/runner/work').filter((needle) => needle.startsWith('/')).sort(), ['/home/runner', '/home/runner/work']);
});

test('machinePaths still lists a site folder one level below the root, so the scan is never empty', () => {
  const b = backslash;
  assert.deepEqual(machinePaths(`C:${b}site`).sort(), ['c:/site', `c:${b}${b}site`, `c:${b}site`].sort());
  assert.deepEqual(machinePaths('/site').filter((needle) => needle.startsWith('/')), ['/site']);
});

test('no text file in build/ contains the path of the site folder or of a folder above it', () => {
  requireBuild();
  const needles = machinePaths(siteDir);
  const leaks = walk(buildDir)
    .filter((file) => /\.(js|css|html|json|txt|xml|svg|map)$/.test(file))
    .flatMap((file) => {
      const text = readFileSync(file, 'utf8').toLowerCase();
      const found = needles.filter((needle) => text.includes(needle)).sort((a, b) => b.length - a.length);
      return found.length ? [`${file.slice(buildDir.length + 1)}: ${found[0]}`] : [];
    });
  assert.deepEqual(leaks, []);
});
