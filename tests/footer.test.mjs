// Issue 0005, edge case E5: the footer's GitHub link comes from `customFields.githubUrl` and disappears when it is missing.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importTs} from './helpers/import-ts.mjs';

const {getGithubUrl} = await importTs('packages/docusaurus-theme-tdocs/src/theme/Footer/githubUrl.ts');

test('a configured URL is used as is', () => {
  assert.equal(getGithubUrl({githubUrl: 'https://github.com/acme/docs'}), 'https://github.com/acme/docs');
});

test('surrounding whitespace is trimmed', () => {
  assert.equal(getGithubUrl({githubUrl: '  https://github.com/acme/docs '}), 'https://github.com/acme/docs');
});

test('no customFields at all → no link', () => {
  assert.equal(getGithubUrl(undefined), undefined);
});

test('customFields without githubUrl → no link', () => {
  assert.equal(getGithubUrl({}), undefined);
});

test('empty or blank githubUrl → no link', () => {
  assert.equal(getGithubUrl({githubUrl: ''}), undefined);
  assert.equal(getGithubUrl({githubUrl: '   '}), undefined);
});

test('a non-string githubUrl → no link', () => {
  assert.equal(getGithubUrl({githubUrl: 42}), undefined);
  assert.equal(getGithubUrl({githubUrl: {url: 'https://github.com/'}}), undefined);
});
