// Issue 0011: dark token values. They live in src/css/tokens-dark.css under html[data-theme='dark'],
// reuse names from tokens.css, are mirrored in tokens-dark.json, and keep text readable (WCAG AA).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cssDir = fileURLToPath(new URL('../packages/docusaurus-theme-tdocs/src/css', import.meta.url));
const read = (f) => readFileSync(join(cssDir, f), 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** name → value for every custom property declared in a CSS text. */
const customProps = (css) => new Map([...stripComments(css).matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)].map((m) => [m[1], m[2].trim()]));

/** The dark block: the single `html[data-theme='dark']` rule of tokens-dark.css. */
function darkBlock() {
  const css = stripComments(read('tokens-dark.css'));
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({selector: m[1].trim(), body: m[2]}));
  assert.equal(rules.length, 1, 'tokens-dark.css holds exactly one rule');
  assert.equal(rules[0].selector.replace(/\s+/g, ' ').replace(/"/g, "'"), "html[data-theme='dark']");
  return customProps(`x{${rules[0].body}}`);
}

// ---------------------------------------------------------------- colour maths (checked against known values)

function parseColor(value) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const rgba = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(value);
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])];
  if (value === 'white') return [255, 255, 255, 1];
  throw new Error(`not a colour: ${value}`);
}

const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a), 1];

function luminance([r, g, b]) {
  const f = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('checker: contrast maths matches known WCAG values', () => {
  assert.equal(contrast(parseColor('#000000'), parseColor('#FFFFFF')).toFixed(2), '21.00');
  assert.equal(contrast(parseColor('#777777'), parseColor('#FFFFFF')).toFixed(2), '4.48');
  assert.deepEqual(over(parseColor('rgba(0, 0, 0, 0.5)'), parseColor('#FFFFFF')), [127.5, 127.5, 127.5, 1]);
});

// ---------------------------------------------------------------- A1 / E2

test('A1: tokens-dark.css is one html[data-theme=dark] rule and only redefines names from tokens.css', () => {
  assert.ok(existsSync(join(cssDir, 'tokens-dark.css')), 'src/css/tokens-dark.css missing');
  const light = customProps(read('tokens.css'));
  const dark = darkBlock();
  assert.ok(dark.size >= 50, `only ${dark.size} dark values`);
  assert.deepEqual([...dark.keys()].filter((name) => !light.has(name)), []);
});

// ---------------------------------------------------------------- A2 / E3

test('A2: tokens-dark.json carries the same values as tokens-dark.css', () => {
  const json = JSON.parse(read('tokens-dark.json'));
  const norm = (v) => String(v).replace(/\s+/g, '').toLowerCase();
  const dark = darkBlock();
  const css = Object.fromEntries([...dark].map(([k, v]) => [k, norm(v)]));
  const mirror = Object.fromEntries(Object.entries(json.tokens).map(([k, v]) => [k, norm(v)]));
  assert.deepEqual(mirror, css);
});

// ---------------------------------------------------------------- A3 / E4

/**
 * Dark value of a token: dark override first, light value otherwise, var() chains resolved through the same lookup.
 * The variables handed to Scalar and to the search plugin resolve too, so a pair can name what those two really paint with.
 */
function resolver() {
  const light = customProps(read('tokens.css'));
  const dark = darkBlock();
  const maps = new Map([...customProps(read('layout-api.css')), ...customProps(read('layout-search.css'))]);
  const get = (name, depth = 0) => {
    assert.ok(depth < 20, `var() chain too deep at ${name}`);
    const value = dark.get(name) ?? light.get(name) ?? maps.get(name);
    assert.ok(value !== undefined, `${name} is not declared`);
    const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
    return ref ? get(ref[1], depth + 1) : value;
  };
  return get;
}

// [text token, background token]; translucent backgrounds are composited over --color-bg-app.
const PAIRS = [
  ['--color-text-primary', '--color-bg-app'],
  ['--color-text-body', '--color-bg-app'],
  ['--color-text-secondary', '--color-bg-app'],
  ['--toc-item-color', '--color-bg-app'],
  ['--sidebar-item-color', '--color-bg-sidebar'],
  ['--sidebar-item-color-active', '--sidebar-item-bg-active'],
  ['--navbar-item-color', '--navbar-bg'],
  ['--navbar-item-color-active', '--navbar-bg'],
  ['--search-color', '--search-bg'],
  ['--search-kbd-color', '--search-kbd-bg'],
  ['--btn-primary-color', '--btn-primary-bg'],
  ['--color-brand-800', '--color-bg-app'],
  // Infima's link colour is --ifm-color-primary → --color-brand-600 (custom.css).
  ['--color-brand-600', '--color-bg-app'],
  // Issue 2026-12-16. Scalar's filled buttons, "Test Request" and "Send": at rest, then under the pointer.
  ['--scalar-button-1-color', '--scalar-button-1'],
  ['--scalar-button-1-color', '--scalar-button-1-hover'],
  // The search plugin has one variable for two jobs: the fill of the selected row, and the matched letters of every other row.
  ['--search-local-hit-active-color', '--search-local-highlight-color'],
  ['--search-local-highlight-color', '--search-local-hit-background'],
  // An HTTP method is drawn twice: white on a fill next to the operation title, and as coloured text in the sidebar.
  ...['get', 'post', 'put', 'patch', 'delete'].flatMap((method) => [
    ['--badge-method-color', `--badge-method-bg-${method}`],
    [`--method-color-${method}`, '--color-bg-sidebar'],
  ]),
];

test('A3: every text/background pair reaches WCAG AA (4.5 : 1) in dark mode', () => {
  const get = resolver();
  const app = parseColor(get('--color-bg-app'));
  const failing = PAIRS.map(([fg, bg]) => {
    const back = over(parseColor(get(bg)), app);
    const ratio = contrast(over(parseColor(get(fg)), back), back);
    return {pair: `${fg} on ${bg}`, ratio: Number(ratio.toFixed(2))};
  }).filter(({ratio}) => ratio < 4.5);
  assert.deepEqual(failing, []);
});

test('A6 (static): the illustration brightness token is 1 in light mode and below 1 in dark mode', () => {
  const light = customProps(read('tokens.css')).get('--hero-illustration-brightness');
  const dark = darkBlock().get('--hero-illustration-brightness');
  assert.equal(light, '1');
  assert.ok(Number(dark) > 0 && Number(dark) < 1, `dark brightness ${dark}`);
});
