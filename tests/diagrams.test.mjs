// Issue 0028: the CSS that paints Mermaid diagrams with the template's tokens.
// Mermaid writes its own colours into a `<style>` inside each SVG, scoped by that SVG's id, so the site rules need
// `!important` to win. This file keeps that hammer inside the diagram container and keeps the values in tokens.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cssDir = fileURLToPath(new URL('../packages/docusaurus-theme-tdocs/src/css', import.meta.url));
const diagramsCss = join(cssDir, 'layout-diagrams.css');

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (file) => stripComments(readFileSync(file, 'utf8'));

/** Splits a selector list on its own commas; a comma inside `:is(…)` belongs to that selector, not to the list. */
function selectorList(prelude) {
  const out = [];
  let depth = 0;
  let current = '';
  for (const char of prelude) {
    if (char === '(') depth++;
    else if (char === ')') depth--;
    if (char === ',' && depth === 0) {
      out.push(current.trim());
      current = '';
    } else current += char;
  }
  out.push(current.trim());
  return out.filter(Boolean);
}

/** Every rule of a stylesheet as {selectors, body}; at-rules keep their prelude as the selector. */
function rules(css) {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({selectors: selectorList(m[1].trim()), body: m[2]}));
}

test('checker: a selector list splits on its own commas, not on those inside :is()', () => {
  assert.deepEqual(selectorList('.a svg :is(rect.x, polygon.y), .b svg .z'), ['.a svg :is(rect.x, polygon.y)', '.b svg .z']);
});

const declarations = (body) => [...body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map((m) => ({prop: m[1], value: m[2].trim()}));

test('0028 A7: the diagram stylesheet exists', () => {
  assert.ok(existsSync(diagramsCss), 'src/css/layout-diagrams.css missing');
});

test('0028 A7 + R5: every !important sits in a rule that only matches inside the diagram container', () => {
  const offenders = rules(read(diagramsCss))
    .filter((rule) => /!important/.test(rule.body))
    .flatMap((rule) => rule.selectors.filter((s) => !s.startsWith('.docusaurus-mermaid-container') && !s.startsWith('@')));
  assert.deepEqual(offenders, []);
});

test('0028 R1: the diagram stylesheet names no font family of its own', () => {
  const fonts = rules(read(diagramsCss))
    .flatMap((rule) => declarations(rule.body))
    .filter((d) => d.prop === 'font-family' || d.prop === 'font')
    .filter((d) => !/^var\(--[\w-]+\)(\s*!important)?$/.test(d.value));
  assert.deepEqual(fonts, []);
});

test('0028 Q2: every --diagram-* token points at another token, never at a value of its own', () => {
  const tokens = [...read(join(cssDir, 'tokens.css')).matchAll(/(--diagram-[\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1], m[2].trim()]);
  assert.ok(tokens.length >= 8, `expected the diagram token group, found ${tokens.length}`);
  const literals = tokens.filter(([, value]) => !/^var\(--[\w-]+\)$/.test(value)).map(([name, value]) => `${name}: ${value}`);
  assert.deepEqual(literals, []);
});

test('0028 Q2: tokens.json mirrors the diagram tokens with the value they resolve to', () => {
  const css = read(join(cssDir, 'tokens.css'));
  const map = new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1], m[2].trim()]));
  const resolve = (value, depth = 0) => {
    const only = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
    assert.ok(depth < 20, `var() chain too deep at ${value}`);
    return only ? resolve(map.get(only[1]) ?? `${only[1]} is not declared`, depth + 1) : value;
  };
  const json = JSON.parse(readFileSync(join(cssDir, 'tokens.json'), 'utf8'));
  const group = json.components?.diagram;
  assert.ok(group, 'tokens.json has no components.diagram');
  const kebab = (key) => key.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase();
  const drift = [];
  const mirrored = new Set();
  for (const [key, value] of Object.entries(group)) {
    if (key.startsWith('$')) continue;
    const name = `--diagram-${kebab(key)}`;
    mirrored.add(name);
    if (!map.has(name)) drift.push(`components.diagram.${key} → ${name} missing in tokens.css`);
    else if (resolve(map.get(name)).replace(/\s+/g, '').toLowerCase() !== String(value).replace(/\s+/g, '').toLowerCase()) {
      drift.push(`${name}: css ${resolve(map.get(name))}, json ${value}`);
    }
  }
  const missing = [...map.keys()].filter((n) => n.startsWith('--diagram-') && !mirrored.has(n)).map((n) => `${n} has no entry in tokens.json`);
  assert.deepEqual([...drift, ...missing], []);
});
