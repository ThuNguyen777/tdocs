// Type sizes per screen width: src/css/tokens-responsive.css re-points the type roles of tokens.css below a width.
// What the browser renders at each width is checked in e2e/responsive-type.spec.ts; this file guards what a browser
// silently forgives — an unknown name, an undeclared scale step, a tier that grows, a JSON mirror that drifted.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cssDir = fileURLToPath(new URL('../packages/docusaurus-theme-tdocs/src/css', import.meta.url));
const read = (f) => readFileSync(join(cssDir, f), 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** name → value for every custom property in a CSS text (later declarations win, as in one rule). */
const customProps = (css) => new Map([...stripComments(css).matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)].map((m) => [m[1], m[2].trim()]));

/** The tiers: [{query, selector, props}] in file order. Anything outside `@media (…) { selector { … } }` is reported. */
function parseTiers(css) {
  const text = stripComments(css);
  const tiers = [];
  const outside = text.replace(/@media\s*\(([^)]*)\)\s*\{\s*([^{}]+?)\s*\{([^{}]*)\}\s*\}/g, (_, query, selector, body) => {
    tiers.push({query: query.replace(/\s+/g, ' ').trim(), selector: selector.trim(), props: customProps(`x{${body}}`)});
    return '';
  });
  return {tiers, outside: outside.trim()};
}

/** px of a value that is a scale step, e.g. `var(--font-size-15)` → 15 given tokens.css; null when it is not one. */
function stepPx(value, base) {
  const m = /^var\((--(?:font-size|line-height)-\d+)\)$/.exec(value);
  if (!m || !base.has(m[1])) return null;
  const px = /^(\d+)px$/.exec(base.get(m[1]));
  return px ? Number(px[1]) : null;
}

/** Problems with a set of tiers against the tokens.css map, as readable lines. Empty = the file is sound. */
function tierProblems(tiers, base) {
  const problems = [];
  const roleName = /^--type-[\w-]+-(size|lh)$/;
  let previous = null;
  for (const tier of tiers) {
    if (tier.selector !== 'html:root') problems.push(`${tier.query}: selector ${tier.selector}, expected html:root`);
    for (const [name, value] of tier.props) {
      if (!roleName.test(name) || !base.has(name)) problems.push(`${tier.query}: ${name} is not a type role of tokens.css`);
      const px = stepPx(value, base);
      if (px === null) {
        problems.push(`${tier.query}: ${name}: ${value} is not a declared px scale step`);
        continue;
      }
      // Wider screen = the tier above, or tokens.css itself for the first tier.
      const widerValue = previous?.props.get(name) ?? base.get(name);
      const wider = widerValue && stepPx(widerValue, base);
      if (wider != null && px > wider) problems.push(`${tier.query}: ${name} grows from ${wider}px to ${px}px`);
    }
    previous = tier;
  }
  return problems;
}

const base = () => customProps(read('tokens.css'));

// ---------------------------------------------------------------- the checkers themselves

test('checker: a tier that grows, an unknown role and an undeclared step are each reported', () => {
  const tokens = new Map([
    ['--font-size-14', '14px'],
    ['--font-size-16', '16px'],
    ['--type-ui-size', 'var(--font-size-14)'],
  ]);
  const css = `
    @media (max-width: 999px) { html:root { --type-ui-size: var(--font-size-16); } }
    @media (max-width: 500px) { :root { --type-uii-size: var(--font-size-14); --type-ui-size: var(--font-size-13); } }`;
  const {tiers, outside} = parseTiers(css);
  assert.equal(outside, '');
  assert.deepEqual(tierProblems(tiers, tokens), [
    'max-width: 999px: --type-ui-size grows from 14px to 16px',
    'max-width: 500px: selector :root, expected html:root',
    'max-width: 500px: --type-uii-size is not a type role of tokens.css',
    'max-width: 500px: --type-ui-size: var(--font-size-13) is not a declared px scale step',
  ]);
});

test('checker: a rule outside a media query is not silently dropped', () => {
  const {outside} = parseTiers('html:root { --type-ui-size: var(--font-size-14); }\n@media (max-width: 1px) { html:root { } }');
  assert.match(outside, /--type-ui-size/);
});

// ---------------------------------------------------------------- the real file

test('the tiers are Full HD (≤2199px), tablet (≤996px) and phone (≤767px), in that order, and nothing else is in the file', () => {
  const {tiers, outside} = parseTiers(read('tokens-responsive.css'));
  assert.equal(outside, '', 'CSS outside the three media queries');
  assert.deepEqual(
    tiers.map((t) => t.query),
    ['max-width: 2199px', 'max-width: 996px', 'max-width: 767px'],
  );
});

test('every tier only re-points type roles of tokens.css at declared scale steps, and no role grows as the screen narrows', () => {
  const {tiers} = parseTiers(read('tokens-responsive.css'));
  assert.ok(tiers.every((t) => t.props.size >= 20), `a tier redefines fewer than 20 roles: ${tiers.map((t) => t.props.size)}`);
  assert.deepEqual(tierProblems(tiers, base()), []);
});

test('tokens-responsive.json carries the same tiers and values as tokens-responsive.css', () => {
  const {tiers} = parseTiers(read('tokens-responsive.css'));
  const json = JSON.parse(read('tokens-responsive.json'));
  const fromCss = Object.fromEntries(tiers.map((t) => [t.query, Object.fromEntries(t.props)]));
  assert.deepEqual(json.tiers, fromCss);
});
