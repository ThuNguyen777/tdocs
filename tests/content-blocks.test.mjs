// Issue 0014: data rules of the MDX content blocks (Callout, CardGrid/Card, Steps/Step, ButtonRow/Button)
// and the Introduction page using them without an import (A8).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {importTs} from './helpers/import-ts.mjs';

const {resolveIconName, linkTarget, countItems} = await importTs('packages/docusaurus-theme-tdocs/src/components/ContentBlocks/rules.ts');

const KNOWN = new Set(['leaf', 'book-open', 'github']);

// ---------------------------------------------------------------- icons (E2)

test('a known icon name comes back unchanged', () => {
  assert.equal(resolveIconName('leaf', KNOWN), 'leaf');
});

test('no icon given → no icon', () => {
  assert.equal(resolveIconName(undefined, KNOWN), undefined);
  assert.equal(resolveIconName(null, KNOWN), undefined);
});

test('an empty or blank icon name → no icon', () => {
  assert.equal(resolveIconName('', KNOWN), undefined);
  assert.equal(resolveIconName('   ', KNOWN), undefined);
});

test('a padded icon name is trimmed', () => {
  assert.equal(resolveIconName(' book-open ', KNOWN), 'book-open');
});

test('E2: an icon name that is not in the pack throws, naming the icon', () => {
  assert.throws(() => resolveIconName('book', KNOWN), {message: 'Unknown icon "book": use a file name from src/icons/'});
});

test('E2: a non-string icon throws instead of rendering an empty tile', () => {
  assert.throws(() => resolveIconName(7, KNOWN), {message: 'Unknown icon "7": use a file name from src/icons/'});
});

// ---------------------------------------------------------------- links (E1)

test('a link target is trimmed and kept', () => {
  assert.equal(linkTarget(' /api '), '/api');
});

test('E1: no target → no link (the card renders as a static block)', () => {
  assert.equal(linkTarget(undefined), undefined);
  assert.equal(linkTarget(null), undefined);
});

test('E1: an empty or blank target → no link', () => {
  assert.equal(linkTarget(''), undefined);
  assert.equal(linkTarget('  '), undefined);
});

test('E1: a non-string target → no link', () => {
  assert.equal(linkTarget(42), undefined);
  assert.equal(linkTarget({to: '/api'}), undefined);
});

// ---------------------------------------------------------------- steps (E7)

test('E7: no children → zero steps', () => {
  assert.equal(countItems(undefined), 0);
  assert.equal(countItems(null), 0);
  assert.equal(countItems([]), 0);
});

test('E7: whitespace-only text between tags is not a step', () => {
  assert.equal(countItems(['\n', '  ']), 0);
});

test('elements are counted; text around them is ignored', () => {
  assert.equal(countItems(['\n', React.createElement('li', {key: 'a'}), '\n', React.createElement('li', {key: 'b'})]), 2);
});

test('a single element child is one step', () => {
  assert.equal(countItems(React.createElement('li')), 1);
});

// ---------------------------------------------------------------- A8

test('A8: the Introduction page uses the blocks without importing them', () => {
  const mdx = readFileSync(new URL('../content/getting-started/introduction.mdx', import.meta.url), 'utf8');
  assert.equal(/^\s*import\s/m.test(mdx), false, 'introduction.mdx must not import anything');
  for (const tag of ['<Callout', '<CardGrid', '<Card ', '<Steps', '<Step ', '<ButtonRow', '<Button ', '<GitHubButton', '<VisuallyHidden']) {
    assert.ok(mdx.includes(tag), `introduction.mdx uses ${tag}`);
  }
});
