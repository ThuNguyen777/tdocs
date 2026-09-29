// Issue 0010: the local search index built by @easyops-cn/docusaurus-search-local. Needs `npm run build`.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const buildDir = join(siteDir, 'build');

// The 16 sidebar pages, written out by hand (issue 0003).
const DOC_PAGES = [
  '/docs/getting-started/introduction',
  '/docs/getting-started/quick-start',
  '/docs/getting-started/installation',
  '/docs/getting-started/configuration',
  '/docs/getting-started/environment',
  '/docs/architecture/system-overview',
  '/docs/architecture/services',
  '/docs/architecture/deployment',
  '/docs/architecture/security',
  '/docs/database/schema-overview',
  '/docs/database/tables',
  '/docs/database/relationships',
  '/docs/database/migrations',
  '/docs/workflows/user-flow',
  '/docs/workflows/betting-flow',
  '/docs/workflows/settlement-flow',
];

const indexFiles = () =>
  existsSync(buildDir) ? readdirSync(buildDir).filter((f) => /^search-index.*\.json$/.test(f)).map((f) => join(buildDir, f)) : [];

/** The index files, failing when there are none — a loop over zero files would pass for nothing. */
const requireIndexFiles = () => {
  const files = indexFiles();
  assert.ok(files.length > 0, 'no build/search-index*.json — run `npm run build` first');
  return files;
};

/** Every page URL an index file lists (documents are `{i, t, u, b}`). */
const urlsIn = (file) =>
  new Set(
    JSON.parse(readFileSync(file, 'utf8'))
      .flatMap((part) => part.documents ?? [])
      .map((doc) => doc.u),
  );

test('A1: the build writes a search index', () => {
  assert.ok(existsSync(join(buildDir, 'index.html')), 'build/ missing — run `npm run build` first');
  assert.ok(indexFiles().length > 0, 'no build/search-index*.json');
});

test('A1 + L3: every index lists exactly the 16 doc pages', () => {
  for (const file of requireIndexFiles()) {
    assert.deepEqual([...urlsIn(file)].sort(), [...DOC_PAGES].sort(), file);
  }
});

test('E4 + M5: the API and Guides placeholder pages are not indexed', () => {
  for (const file of requireIndexFiles()) {
    const leaked = [...urlsIn(file)].filter((u) => /^\/(api|guides)\b/.test(u));
    assert.deepEqual(leaked, [], file);
  }
});

test('A7: the search plugin is pinned to 0.55.3 and the lockfile installs that version', () => {
  const pkg = JSON.parse(readFileSync(join(siteDir, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(siteDir, 'package-lock.json'), 'utf8'));
  const name = '@easyops-cn/docusaurus-search-local';
  assert.deepEqual(
    {pkg: pkg.dependencies[name], lock: lock.packages[`node_modules/${name}`]?.version},
    {pkg: '0.55.3', lock: '0.55.3'},
  );
});

test('A8: the look-alike search box from issue 0006 is gone', () => {
  assert.equal(existsSync(join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'theme', 'SearchBar')), false);
});
