// Vietnamese labels for the template's own strings (the theme package: src/translations/vi.json). Docusaurus and the search plugin ship
// Vietnamese for their own labels; the ids the template adds with translate() have no translation anywhere else,
// so a site with `defaultLocale: 'vi'` would show them in English.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const siteDir = fileURLToPath(new URL('..', import.meta.url));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// The labels ship with the theme package (translations/<locale>.json, Docusaurus' code.json shape) since 2026-09-29.
const readCodeJson = (locale) => {
  const file = join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'translations', `${locale}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
};

/** Translation ids passed to translate() or <Translate> anywhere in the site's src/ or the theme package's src/. */
function usedIds() {
  const ids = new Set();
  const sources = [join(siteDir, 'src'), join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src')];
  for (const file of sources.flatMap(walk).filter((f) => /\.(ts|tsx|js|jsx)$/.test(f))) {
    const source = readFileSync(file, 'utf8');
    for (const [, id] of source.matchAll(/translate\(\s*\{\s*id:\s*['"]([^'"]+)['"]/g)) ids.add(id);
    for (const [, id] of source.matchAll(/<Translate\b[^>]*\bid=['"]([^'"]+)['"]/g)) ids.add(id);
  }
  return ids;
}

const missingIn = (translations, ids) => [...ids].filter((id) => !(typeof translations[id]?.message === 'string' && translations[id].message.trim())).sort();

test('the scan finds the template ids written in the source', () => {
  // Hand-copied from src/ on 2026-09-17: one per component that calls translate().
  const expected = [
    'theme.colorMode.switchToDark',
    'theme.colorMode.switchToLight',
    'theme.docs.breadcrumbs.docs',
    'theme.docs.related.title',
    'theme.docs.toc.title',
    'theme.footer.github',
    'theme.footer.navAriaLabel',
    'theme.scalarApiReference.loadFailed',
    'theme.scalarApiReference.loading',
  ];
  const ids = usedIds();
  assert.deepEqual(expected.filter((id) => !ids.has(id)), []);
});

test('every id the template uses has a Vietnamese message', () => {
  assert.deepEqual(missingIn(readCodeJson('vi'), usedIds()), []);
});

test('every label the English file overrides is overridden in Vietnamese too', () => {
  // Otherwise the Vietnamese site falls back to the plugin's own wording, not the template's (e.g. the search box).
  assert.deepEqual(missingIn(readCodeJson('vi'), Object.keys(readCodeJson('en'))), []);
});
