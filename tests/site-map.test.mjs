// Static checks on the built site for issue 0003. Run after `npm run build`.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, statSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const buildDir = fileURLToPath(new URL('../build', import.meta.url));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// Routes from the mockup's sidebar, written out by hand.
const DOC_PAGES = [
  'docs/getting-started/introduction',
  'docs/getting-started/quick-start',
  'docs/getting-started/installation',
  'docs/getting-started/configuration',
  'docs/getting-started/environment',
  'docs/architecture/system-overview',
  'docs/architecture/services',
  'docs/architecture/deployment',
  'docs/architecture/security',
  'docs/database/schema-overview',
  'docs/database/tables',
  'docs/database/relationships',
  'docs/database/migrations',
  'docs/workflows/user-flow',
  'docs/workflows/betting-flow',
  'docs/workflows/settlement-flow',
];

// A9: exactly the 16 docs pages, no leftover or extra doc page.
test('build has exactly the 16 docs pages of the mockup sidebar', () => {
  assert.ok(existsSync(join(buildDir, 'index.html')), 'build/index.html missing — run `npm run build` first');
  const built = walk(join(buildDir, 'docs'))
    .filter((file) => file.endsWith('index.html'))
    .map((file) => relative(buildDir, file).split(sep).slice(0, -1).join('/'))
    .sort();
  assert.deepEqual(built, [...DOC_PAGES].sort());
});

// A9 + E2: the two navbar targets that are not in the sidebar.
test('build has the API and Guides placeholder pages', () => {
  const missing = ['api', 'guides'].filter((page) => !existsSync(join(buildDir, page, 'index.html')));
  assert.deepEqual(missing, []);
});
