// Issue 0008: "Related" data from front matter (E3–E5) and the TOC wrapper staying a wrapper (A9).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importTs} from './helpers/import-ts.mjs';

const {toRelatedLinks} = await importTs('packages/docusaurus-theme-tdocs/src/components/RelatedLinks/related.ts');

const KNOWN = new Set(['file-text', 'settings', 'database']);

test('valid entries come through in order with their icons', () => {
  const input = [
    {label: 'System Overview', to: '/docs/architecture/system-overview', icon: 'file-text'},
    {label: 'API Authentication', to: '/api', icon: 'settings'},
  ];
  assert.deepEqual(toRelatedLinks(input, KNOWN), [
    {label: 'System Overview', to: '/docs/architecture/system-overview', icon: 'file-text'},
    {label: 'API Authentication', to: '/api', icon: 'settings'},
  ]);
});

test('an entry without an icon has no icon', () => {
  assert.deepEqual(toRelatedLinks([{label: 'A', to: '/a'}], KNOWN), [{label: 'A', to: '/a', icon: undefined}]);
});

test('E3: an icon name with no file keeps the link and drops the icon', () => {
  assert.deepEqual(toRelatedLinks([{label: 'A', to: '/a', icon: 'no-such-icon'}], KNOWN), [{label: 'A', to: '/a', icon: undefined}]);
});

test('E3: a non-string icon is dropped', () => {
  assert.deepEqual(toRelatedLinks([{label: 'A', to: '/a', icon: 42}], KNOWN), [{label: 'A', to: '/a', icon: undefined}]);
});

test('E4: an empty list gives no links', () => {
  assert.deepEqual(toRelatedLinks([], KNOWN), []);
});

test('E5: a value that is not a list gives no links', () => {
  for (const value of ['System Overview', {label: 'A', to: '/a'}, 7, null, undefined]) {
    assert.deepEqual(toRelatedLinks(value, KNOWN), [], JSON.stringify(value));
  }
});

test('an entry missing its label or target is skipped, the others stay', () => {
  const input = [{to: '/a'}, {label: 'B'}, {label: 'C', to: '/c'}, 'D', null];
  assert.deepEqual(toRelatedLinks(input, KNOWN), [{label: 'C', to: '/c', icon: undefined}]);
});

test('blank label or target is skipped; surrounding whitespace is trimmed', () => {
  const input = [{label: '  ', to: '/a'}, {label: 'B', to: ' '}, {label: ' C ', to: ' /c '}];
  assert.deepEqual(toRelatedLinks(input, KNOWN), [{label: 'C', to: '/c', icon: undefined}]);
});

// A9 — the issue asks for this exact check: the TOC override must import the original component (a wrapper),
// not carry a copy of its body. Reading the import is the only observable difference between the two.
test('A9: the TOC override wraps the original component', () => {
  const source = readFileSync(new URL('../packages/docusaurus-theme-tdocs/src/theme/DocItem/TOC/Desktop/index.tsx', import.meta.url), 'utf8');
  // Inside the package the original is reached through @theme-init (@theme-original would point back at this file).
  assert.match(source, /from\s+['"]@theme-init\/DocItem\/TOC\/Desktop['"]/);
  assert.doesNotMatch(source, /from\s+['"]@theme\/TOC['"]/, 'imports TOC directly — looks like an ejected copy');
});
