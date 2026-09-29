// Issue 0012: which mode the sun button switches to, and the label it announces.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importTs} from './helpers/import-ts.mjs';

const {nextMode} = await importTs('packages/docusaurus-theme-tdocs/src/components/ColorModeButton/nextMode.ts');

test('light switches to dark', () => {
  assert.equal(nextMode('light'), 'dark');
});

test('dark switches to light', () => {
  assert.equal(nextMode('dark'), 'light');
});

test('E2: an unknown current mode is treated as light, so the button offers dark', () => {
  assert.equal(nextMode('blue'), 'dark');
  assert.equal(nextMode(''), 'dark');
  assert.equal(nextMode(undefined), 'dark');
  assert.equal(nextMode(null), 'dark');
});

test('two presses return to the start (E1)', () => {
  assert.equal(nextMode(nextMode('light')), 'light');
  assert.equal(nextMode(nextMode('dark')), 'dark');
});
