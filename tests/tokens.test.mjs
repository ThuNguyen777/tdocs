// Static checks for issue 0004: tokens, the Infima mapping, icons, logo, illustration.
// Build-dependent checks need a fresh `npm run build`.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const cssDir = join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'css');
const buildDir = join(siteDir, 'build');

const read = (file) => readFileSync(file, 'utf8');
const rel = (file) => relative(siteDir, file).split(sep).join('/');

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// Blank out comments but keep offsets and newlines, so reported line numbers stay true.
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** Every `property: value` declaration, with its line. Selectors and at-rule preludes are not matched. */
function declarations(css) {
  const text = stripComments(css);
  return [...text.matchAll(/([\w-]+)\s*:\s*([^;{}]+?)\s*(?=[;}])/g)].map((m) => ({
    prop: m[1],
    value: m[2].trim(),
    line: lineAt(text, m.index),
  }));
}

const customPropertyMap = (css) =>
  new Map(declarations(css).filter((d) => d.prop.startsWith('--')).map((d) => [d.prop, d.value]));

function resolveVar(map, value, depth = 0) {
  assert.ok(depth < 20, `var() chain too deep at ${value}`);
  const only = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
  if (!only) return value;
  assert.ok(map.has(only[1]), `${only[1]} is not declared`);
  return resolveVar(map, map.get(only[1]), depth + 1);
}

const COLOR_LITERAL = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;

/** Literal colours and px values other than 1px / -1px, reported as `file:line value`. */
function findLiterals(css, name) {
  const found = [];
  for (const d of declarations(css)) {
    if (COLOR_LITERAL.test(d.value)) found.push(`${name}:${d.line} ${d.prop}: ${d.value}`);
    for (const m of d.value.matchAll(/(?<![\w.-])(-?\d*\.?\d+)px\b/g)) {
      if (m[1] !== '1' && m[1] !== '-1') found.push(`${name}:${d.line} ${d.prop}: ${d.value}`);
    }
  }
  return found;
}

function findUndeclaredVars(css, name, declared) {
  const text = stripComments(css);
  return [...text.matchAll(/var\(\s*(--[\w-]+)/g)]
    .filter((m) => !declared.has(m[1]))
    .map((m) => `${name}:${lineAt(text, m.index)} ${m[1]}`);
}

const tokensCss = () => read(join(cssDir, 'tokens.css'));
const layoutFiles = () => readdirSync(cssDir).filter((f) => /^layout-.*\.css$/.test(f)).map((f) => join(cssDir, f));
const moduleFiles = () => walk(join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src')).filter((f) => f.endsWith('.module.css'));

// ---------------------------------------------------------------- the checkers themselves

test('checker: a literal colour and a px value are reported with file and line', () => {
  const css = '/* #fff 20px in a comment is fine */\n.a {\n  border: 1px solid var(--x);\n  color: #fff;\n  margin: 0 12px;\n}\n';
  assert.deepEqual(findLiterals(css, 'layout-x.css'), ['layout-x.css:4 color: #fff', 'layout-x.css:5 margin: 0 12px']);
});

test('checker: a var() with no declaration is reported with file and line', () => {
  const css = '.a {\n  color: var(--color-brand-600);\n  background: var(--color-brand-650);\n}\n';
  assert.deepEqual(findUndeclaredVars(css, 'x.css', new Set(['--color-brand-600'])), ['x.css:3 --color-brand-650']);
});

// ---------------------------------------------------------------- A1 / E3

test('A1: every var() in site CSS points at a declared variable', () => {
  const siteFiles = [join(cssDir, 'tokens.css'), join(cssDir, 'custom.css'), ...layoutFiles(), ...moduleFiles()];
  const frameworkFiles = [
    join(siteDir, 'node_modules', 'infima', 'dist', 'css', 'default', 'default.css'),
    ...walk(join(siteDir, 'node_modules', '@docusaurus', 'theme-classic', 'lib')).filter((f) => f.endsWith('.css')),
  ];
  const declared = new Set(
    [...siteFiles, ...frameworkFiles].flatMap((f) => declarations(read(f)).filter((d) => d.prop.startsWith('--')).map((d) => d.prop)),
  );
  assert.ok(declared.has('--ifm-color-primary') && declared.has('--doc-sidebar-width'), 'framework variables were not collected');
  assert.deepEqual(siteFiles.flatMap((f) => findUndeclaredVars(read(f), rel(f), declared)), []);
});

// ---------------------------------------------------------------- A2 / R1

test('A2: custom.css only maps variables onto var(--token), 100%, none or 0', () => {
  const decls = declarations(read(join(cssDir, 'custom.css')));
  assert.ok(decls.some((d) => d.prop === '--ifm-color-primary'), 'custom.css maps nothing yet');
  const bad = decls
    .filter((d) => !d.prop.startsWith('--') || !(/^var\(--[\w-]+\)$/.test(d.value) || ['100%', 'none', '0'].includes(d.value)))
    .map((d) => `custom.css:${d.line} ${d.prop}: ${d.value}`);
  assert.deepEqual(bad, []);
});

// ---------------------------------------------------------------- A3 / E2

test('A3: layout and module CSS hold no literal colour and no px other than 1px', () => {
  const files = [...layoutFiles(), ...moduleFiles()];
  assert.ok(files.length >= 4, 'layout-*.css files not found');
  assert.deepEqual(files.flatMap((f) => findLiterals(read(f), rel(f))), []);
});

// ---------------------------------------------------------------- A4 / E4

// JSON group → CSS variable prefix. Leaf keys are camelCase in JSON, kebab-case in CSS.
const JSON_TO_CSS = [
  [['color', 'bg'], '--color-bg-'],
  [['color', 'brand'], '--color-brand-'],
  [['color', 'surface'], '--color-surface-'],
  [['color', 'border'], '--color-border-'],
  [['color', 'text'], '--color-text-'],
  [['color', 'blue'], '--color-accent-blue-'],
  [['color', 'semantic'], '--color-'],
  [['color', 'code'], '--color-code-'],
  [['color', 'illustration'], '--color-illus-'],
  [['radius'], '--radius-'],
  [['layout'], '--'],
  [['font', 'size'], '--font-size-'],
];
const kebab = (key) => key.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase();
const normalize = (value) => String(value).replace(/\s*\(spec[^)]*\)\s*$/, '').replace(/\s+/g, '').toLowerCase();

test('A4: tokens.json carries the same colour, radius, layout and font-size values as tokens.css', () => {
  const css = customPropertyMap(tokensCss());
  const json = JSON.parse(read(join(cssDir, 'tokens.json')));
  const produced = new Set();
  const drift = [];
  for (const [path, prefix] of JSON_TO_CSS) {
    const group = path.reduce((node, key) => node?.[key], json);
    assert.ok(group, `tokens.json has no ${path.join('.')}`);
    for (const [key, value] of Object.entries(group)) {
      if (key.startsWith('$') || key === 'usage') continue;
      const name = prefix + kebab(key);
      produced.add(name);
      if (!css.has(name)) drift.push(`${path.join('.')}.${key} → ${name} missing in tokens.css`);
      else if (normalize(resolveVar(css, css.get(name))) !== normalize(value)) {
        drift.push(`${name}: css ${resolveVar(css, css.get(name))}, json ${value}`);
      }
    }
  }
  const unmirrored = [...css.keys()].filter((n) => /^--(color|radius|font-size)-/.test(n) && !produced.has(n));
  assert.deepEqual([...drift, ...unmirrored.map((n) => `${n} has no entry in tokens.json`)], []);
});

// ---------------------------------------------------------------- A13

test('A13: tokens.css declares the icon scale, stroke and colours', () => {
  const css = customPropertyMap(tokensCss());
  const actual = {
    sizes: ['16', '18', '20', '24', '28', '32'].map((s) => css.get(`--icon-size-${s}`)),
    stroke: css.get('--icon-stroke-width'),
    defaultSize: css.has('--icon-size') ? resolveVar(css, css.get('--icon-size')) : undefined,
    color: css.get('--icon-color'),
    colorActive: css.get('--icon-color-active'),
  };
  assert.deepEqual(actual, {
    sizes: ['16px', '18px', '20px', '24px', '28px', '32px'],
    stroke: '1.8',
    defaultSize: '24px',
    color: 'var(--color-text-secondary)',
    colorActive: 'var(--color-brand-800)',
  });
});

test('A13 + L3: none of the icon pack spec colours made it into tokens.css', () => {
  const text = stripComments(tokensCss()).toLowerCase();
  assert.deepEqual(['#5f6f8c', '#237b4d', '#2f9e62'].filter((hex) => text.includes(hex)), []);
});

// ---------------------------------------------------------------- A5 / E6 / E7

// ---------------------------------------------------------------- A6

test('A5 (issue 0020): the favicon is static/img/favicon.svg and the old .ico is gone', () => {
  assert.ok(existsSync(join(siteDir, 'static', 'img', 'favicon.svg')), 'static/img/favicon.svg missing');
  assert.equal(existsSync(join(siteDir, 'static', 'img', 'favicon.ico')), false);
});

test('A5 (issue 0020): every built page links the SVG favicon under baseUrl, and no page links an .ico', () => {
  assert.ok(existsSync(join(buildDir, 'index.html')), 'build/ missing — run `npm run build` first');
  const pages = walk(buildDir).filter((f) => f.endsWith('.html'));
  assert.ok(pages.length > 0);
  const wrong = pages.filter((f) => {
    // The build minifies HTML, so attribute quotes are optional: `<link data-rh=true rel=icon href=/img/favicon.ico />`.
    const icons = [...read(f).matchAll(/<link\b[^>]*\brel=["']?icon\b[^>]*>/g)].map((m) => m[0]);
    return icons.length !== 1 || !/\bhref=["']?\/img\/favicon\.svg[\s"'/>]/.test(icons[0]) || /\.ico\b/.test(icons[0]);
  });
  assert.deepEqual(wrong.map(rel), []);
});

// ---------------------------------------------------------------- A7 / E8

test('A7: in the bundled CSS the tokens come before the Infima mapping', () => {
  const cssFiles = walk(join(buildDir, 'assets', 'css')).filter((f) => f.endsWith('.css'));
  assert.ok(cssFiles.length > 0, 'no bundled CSS — run `npm run build` first');
  const bundle = cssFiles.map(read).join('\n');
  const tokenAt = bundle.search(/--color-brand-600:\s*#2c8d5b/i);
  const mappingAt = bundle.search(/--ifm-color-primary:\s*var\(--color-brand-600\)/);
  assert.ok(tokenAt >= 0, 'token declaration not in bundle');
  assert.ok(mappingAt >= 0, 'Infima mapping not in bundle');
  assert.ok(tokenAt < mappingAt, `tokens at ${tokenAt}, mapping at ${mappingAt}`);
});

// ---------------------------------------------------------------- A12

test('A12: illustration is a cropped WebP with alpha', () => {
  const file = join(siteDir, 'packages', 'docusaurus-theme-tdocs', 'src', 'images', 'illustration.webp');
  assert.ok(existsSync(file), 'src/images/illustration.webp missing');
  const webp = readFileSync(file);
  // RIFF container; VP8X is the extended header that carries the alpha flag and the canvas size.
  const header = {
    riff: webp.toString('ascii', 0, 4),
    webp: webp.toString('ascii', 8, 12),
    chunk: webp.toString('ascii', 12, 16),
    alpha: (webp[20] & 0x10) !== 0,
    width: webp.readUIntLE(24, 3) + 1,
    height: webp.readUIntLE(27, 3) + 1,
  };
  assert.deepEqual(header, {riff: 'RIFF', webp: 'WEBP', chunk: 'VP8X', alpha: true, width: 1412, height: 994});
});
