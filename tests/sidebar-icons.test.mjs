// Issue 0007: sidebar icons. A9 checks the source (class ↔ icon file ↔ CSS rule); A7 checks the built CSS
// really carries each icon's bytes. Needs a fresh `npm run build` for A7.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from './helpers/import-ts.mjs';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const iconsDir = join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'icons');
const buildDir = join(siteDir, 'build');
const PREFIX = 'sidebar-icon--';

// Read off the docs mockup by hand (issue 0007, section 2). Betting Flow shares `workflow` (decision Q1).
const EXPECTED_ICONS = {
  'getting-started/introduction': 'home',
  'getting-started/quick-start': 'play-circle',
  'getting-started/installation': 'download',
  'getting-started/configuration': 'settings',
  'getting-started/environment': 'server',
  'architecture/system-overview': 'network',
  'architecture/services': 'cube',
  'architecture/deployment': 'cloud',
  'architecture/security': 'shield',
  'database/schema-overview': 'database',
  'database/tables': 'table',
  'database/relationships': 'link',
  'database/migrations': 'file-text',
  'workflows/user-flow': 'workflow',
  'workflows/betting-flow': 'workflow',
  'workflows/settlement-flow': 'flag',
};

const {default: sidebars} = await importTs('sidebars.ts');

/** Every doc item in every sidebar: {id, className}. */
function docItems(items) {
  return items.flatMap((item) => {
    if (typeof item === 'string') return [{id: item, className: undefined}];
    if (item.type === 'category') return docItems(item.items);
    if (item.type === 'doc') return [{id: item.id, className: item.className}];
    return [];
  });
}

/** Icon names referenced by a class string, e.g. "foo sidebar-icon--home" → ["home"]. */
const iconClasses = (className = '') =>
  className
    .split(/\s+/)
    .filter((c) => c.startsWith(PREFIX))
    .map((c) => c.slice(PREFIX.length));

/** icon name → the url() inside the rule for `.sidebar-icon--<name>` in a stylesheet. */
function iconRules(css) {
  const rules = new Map();
  for (const m of css.matchAll(/\.sidebar-icon--([\w-]+)[^{}]*\{([^}]*)\}/g)) {
    const url = /mask-image\s*:\s*url\(\s*["']?([^"')]+)["']?\s*\)/.exec(m[2]);
    if (url) rules.set(m[1], url[1]);
  }
  return rules;
}

const items = docItems(Object.values(sidebars).flat());

// ---------------------------------------------------------------- the helper itself

test('checker: iconClasses picks only sidebar-icon classes', () => {
  assert.deepEqual(iconClasses('menu sidebar-icon--home extra'), ['home']);
  assert.deepEqual(iconClasses(undefined), []);
});

test('checker: iconRules reads source and minified rules', () => {
  const css = ".sidebar-icon--home > .menu__link::before {\n  mask-image: url('../icons/home.svg');\n}\n.sidebar-icon--cube>.menu__link:before{-webkit-mask-image:url(data:image/svg+xml;base64,AAA=);mask-image:url(data:image/svg+xml;base64,AAA=)}";
  assert.deepEqual([...iconRules(css)], [
    ['home', '../icons/home.svg'],
    ['cube', 'data:image/svg+xml;base64,AAA='],
  ]);
});

// ---------------------------------------------------------------- mapping

test('every sidebar page carries the icon read off the mockup', () => {
  const actual = Object.fromEntries(items.map(({id, className}) => [id, iconClasses(className).join(' ')]));
  assert.deepEqual(actual, EXPECTED_ICONS);
});

// ---------------------------------------------------------------- A9 / E3

test('A9: every sidebar-icon class has an icon file and a CSS rule pointing at that file', () => {
  const css = readFileSync(join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'css', 'layout-sidebar.css'), 'utf8');
  const rules = iconRules(css);
  const problems = [];
  for (const name of new Set(items.flatMap(({className}) => iconClasses(className)))) {
    if (!existsSync(join(iconsDir, `${name}.svg`))) problems.push(`${PREFIX}${name}: no src/icons/${name}.svg`);
    if (!rules.has(name)) problems.push(`${PREFIX}${name}: no rule in layout-sidebar.css`);
    else if (rules.get(name) !== `../icons/${name}.svg`) problems.push(`${PREFIX}${name}: rule points at ${rules.get(name)}`);
  }
  assert.deepEqual(problems, []);
});

// ---------------------------------------------------------------- 0026 A2: every icon of the pack is drawable

// The pack is the folder: every outline SVG in src/icons/. brand-mark.svg is the old logo, not an outline icon.
const packIcons = () =>
  readdirSync(iconsDir)
    .filter((file) => file.endsWith('.svg') && file !== 'brand-mark.svg')
    .map((file) => file.slice(0, -'.svg'.length))
    .sort();

test('0026 A2: the pack holds the 43 outline icons (the folder is read, not trusted)', () => {
  assert.equal(packIcons().length, 43);
});

test('0026 A2: every icon of the pack has exactly one sidebar rule pointing at its own file', () => {
  const css = readFileSync(join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'css', 'layout-sidebar.css'), 'utf8');
  const counts = new Map();
  for (const m of css.matchAll(/\.sidebar-icon--([\w-]+)\s*>\s*\.menu__link::before\s*\{([^}]*)\}/g)) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  const rules = iconRules(css);
  const problems = packIcons().flatMap((name) => {
    if (!counts.has(name)) return [`${name}: no rule`];
    if (counts.get(name) > 1) return [`${name}: ${counts.get(name)} rules`];
    if (rules.get(name) !== `../icons/${name}.svg`) return [`${name}: rule points at ${rules.get(name)}`];
    return [];
  });
  assert.deepEqual(problems, []);
});

// Added to the owner's pack on 2026-12-16 for the light/dark button, where it takes turns with the sun.
test('moon is drawn like sun: same box, 1.8 outline, round ends, the colour of the text', () => {
  const [moon, sun] = ['moon', 'sun'].map((name) => readFileSync(join(iconsDir, `${name}.svg`), 'utf8'));
  assert.equal(moon.split('>')[0], sun.split('>')[0]);
  const outline = (svg) => [...svg.matchAll(/ ((?:stroke|fill)[\w-]*="[^"]*")/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(outline(moon))].sort(), [...new Set(outline(sun))].sort());
});

test('every icon of the pack can be named in `related:` of a page', () => {
  const source = readFileSync(join(iconsDir, '..', 'components', 'RelatedLinks', 'icons.ts'), 'utf8');
  const imported = new Map([...source.matchAll(/import (\w+) from '\.\.\/\.\.\/icons\/([\w-]+)\.svg'/g)].map((m) => [m[2], m[1]]));
  const problems = packIcons().filter((name) => !imported.has(name) || !source.includes(`  '${name}': ${imported.get(name)},`));
  assert.deepEqual(problems, []);
});

test('0026 E6: the old logo brand-mark gets no sidebar rule', () => {
  const css = readFileSync(join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'css', 'layout-sidebar.css'), 'utf8');
  assert.equal(iconRules(css).has('brand-mark'), false);
});

// ---------------------------------------------------------------- A7

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function bytesOf(url) {
  if (url.startsWith('data:')) {
    const [meta, data] = url.slice(5).split(',', 2);
    return meta.endsWith(';base64') ? Buffer.from(data, 'base64') : Buffer.from(decodeURIComponent(data));
  }
  const file = join(buildDir, url.split(/[?#]/)[0]);
  return existsSync(file) ? readFileSync(file) : undefined;
}

test('A7 + 0026 A3: the built CSS carries every icon of the pack with the exact bytes of its file', () => {
  const cssFiles = walk(join(buildDir, 'assets', 'css')).filter((f) => f.endsWith('.css'));
  assert.ok(cssFiles.length > 0, 'no bundled CSS — run `npm run build` first');
  const rules = iconRules(cssFiles.map((f) => readFileSync(f, 'utf8')).join('\n'));
  const problems = [];
  for (const name of packIcons()) {
    const url = rules.get(name);
    if (!url) {
      problems.push(`${name}: no rule in the bundle`);
      continue;
    }
    const bytes = bytesOf(url);
    if (!bytes) problems.push(`${name}: ${url} not found in build/`);
    else if (!bytes.equals(readFileSync(join(iconsDir, `${name}.svg`)))) problems.push(`${name}: bundled bytes differ from src/icons/${name}.svg`);
  }
  assert.deepEqual(problems, []);
});
