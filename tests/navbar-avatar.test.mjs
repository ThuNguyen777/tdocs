// Issue 0006, edge case E5: the avatar letter comes from the navbar item's `label`; no usable label → no avatar.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importTs} from './helpers/import-ts.mjs';

const {getAvatarInitial} = await importTs('packages/docusaurus-theme-tdocs/src/components/NavbarAvatar/initial.ts');

test('a configured letter is shown', () => {
  assert.equal(getAvatarInitial('N'), 'N');
});

test('surrounding whitespace is trimmed', () => {
  assert.equal(getAvatarInitial('  N '), 'N');
});

test('a longer label is kept whole (the project decides what fits)', () => {
  assert.equal(getAvatarInitial('AB'), 'AB');
});

test('missing label → no avatar', () => {
  assert.equal(getAvatarInitial(undefined), undefined);
  assert.equal(getAvatarInitial(null), undefined);
});

test('empty or blank label → no avatar', () => {
  assert.equal(getAvatarInitial(''), undefined);
  assert.equal(getAvatarInitial('   '), undefined);
});

test('a non-string label → no avatar', () => {
  assert.equal(getAvatarInitial(7), undefined);
  assert.equal(getAvatarInitial(['N']), undefined);
});
