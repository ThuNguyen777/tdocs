import {expect, test, type Page} from '@playwright/test';

// Issue 0028: Mermaid diagrams. Sample diagrams live on two existing pages (the site keeps exactly 16 doc pages):
// User Flow (.mdx) — a left-to-right flowchart and a state diagram, plus a `js` code block;
// Betting Flow (.md, read as plain Markdown) — a sequence diagram and an ER diagram.
// Diagrams are drawn in the browser: the built HTML holds neither the code block nor the SVG, so every check is here.
const USER_FLOW = '/docs/workflows/user-flow';
const BETTING_FLOW = '/docs/workflows/betting-flow';

const diagrams = (page: Page) => page.locator('.docusaurus-mermaid-container svg');

const near = (actual: number, expected: number, tolerance: number, what: string) =>
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance);

/** Records console errors, uncaught page errors and requests to any host other than the test server. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const host = new URL(r.url()).hostname;
    if (host !== '127.0.0.1' && host !== 'localhost') problems.push(`outside request: ${r.url()}`);
  });
  return problems;
}

test('0028 A1 + E2: the .mdx page draws both of its diagrams and keeps no mermaid code block', async ({page}) => {
  await page.goto(USER_FLOW);
  await expect(diagrams(page)).toHaveCount(2, {timeout: 20_000});
  await expect(page.locator('code.language-mermaid, pre.language-mermaid')).toHaveCount(0);
});

test('0028 A2: the .md page, read as plain Markdown, draws both of its diagrams', async ({page}) => {
  await page.goto(BETTING_FLOW);
  await expect(diagrams(page)).toHaveCount(2, {timeout: 20_000});
  await expect(page.locator('code.language-mermaid, pre.language-mermaid')).toHaveCount(0);
});

test('0028 E6: a js code block on a diagram page stays a highlighted code block', async ({page}) => {
  await page.goto(USER_FLOW);
  await expect(diagrams(page)).toHaveCount(2, {timeout: 20_000});
  const block = page.locator('pre.language-js');
  await expect(block).toHaveCount(1);
  await expect(block).toContainText('fetch(');
});

// ---------------------------------------------------------------- colours, font, placement

type Check = [selector: string, property: string, token: string];

// Selectors read off the SVG Mermaid 12.0.0 draws (issue 0028 notes). Every selector must match at least one element,
// so a Mermaid upgrade that renames them turns these tests red instead of silently checking nothing.
const CHECKS: Record<string, {page: string; role: string; checks: Check[]}> = {
  flowchart: {
    page: USER_FLOW,
    role: 'flowchart-v2',
    checks: [
      ['rect.label-container, polygon.label-container', 'fill', '--diagram-node-bg'],
      ['rect.label-container, polygon.label-container', 'stroke', '--diagram-node-border'],
      ['span.nodeLabel', 'color', '--diagram-text'],
      ['.edgePaths path', 'stroke', '--diagram-line'],
      ['.arrowMarkerPath', 'fill', '--diagram-line'],
      ['span.edgeLabel', 'color', '--diagram-text'],
      ['.labelBkg', 'background-color', '--diagram-label-bg'],
      ['g.edgeLabel, span.edgeLabel', 'background-color', '--diagram-label-bg'],
      ['.edgeLabel p', 'background-color', '--diagram-label-bg'],
    ],
  },
  state: {
    page: USER_FLOW,
    role: 'stateDiagram',
    checks: [
      ['rect.label-container', 'fill', '--diagram-node-bg'],
      ['rect.label-container', 'stroke', '--diagram-node-border'],
      ['span.nodeLabel', 'color', '--diagram-text'],
      ['path.transition', 'stroke', '--diagram-line'],
      ['circle.state-start', 'fill', '--diagram-line'],
      ['span.edgeLabel', 'color', '--diagram-text'],
      ['g.edgeLabel, span.edgeLabel', 'background-color', '--diagram-label-bg'],
      ['.edgeLabel p', 'background-color', '--diagram-label-bg'],
      ['marker path', 'stroke', '--diagram-line'],
    ],
  },
  sequence: {
    page: BETTING_FLOW,
    role: 'sequence',
    checks: [
      ['rect.actor', 'fill', '--diagram-node-bg'],
      ['rect.actor', 'stroke', '--diagram-node-border'],
      ['text.actor', 'fill', '--diagram-text'],
      ['line.actor-line', 'stroke', '--diagram-line'],
      ['line.messageLine0, line.messageLine1', 'stroke', '--diagram-line'],
      ['text.messageText', 'fill', '--diagram-text'],
      ['rect.note', 'fill', '--diagram-note-bg'],
      ['rect.note', 'stroke', '--diagram-note-border'],
      ['text.noteText', 'fill', '--diagram-text'],
    ],
  },
  er: {
    page: BETTING_FLOW,
    role: 'er',
    checks: [
      ['rect.label-container', 'fill', '--diagram-node-bg'],
      ['rect.label-container', 'stroke', '--diagram-node-border'],
      ['span.nodeLabel', 'color', '--diagram-text'],
      ['path.relationshipLine', 'stroke', '--diagram-line'],
      // An entity with attributes is drawn as an outline with a title band and alternating rows.
      ['g.outer-path path:first-child', 'fill', '--diagram-node-bg'],
      ['g.row-rect-odd path', 'fill', '--diagram-node-bg'],
      ['g.row-rect-even path', 'fill', '--diagram-row-alt-bg'],
      // Crow's foot ends: the "zero" circle stays hollow, the strokes take the line colour.
      ['marker.er circle', 'fill', '--diagram-label-bg'],
      ['marker.er path, marker.er circle', 'stroke', '--diagram-line'],
      ['g.edgeLabel, span.edgeLabel', 'background-color', '--diagram-label-bg'],
      ['.edgeLabel p', 'background-color', '--diagram-label-bg'],
    ],
  },
  // Sequence line ends: filled heads and the sequence-number circle take the line colour, every end is stroked with
  // it, and a stick arrow head stays hollow.
  sequenceMarkers: {
    page: BETTING_FLOW,
    role: 'sequence',
    checks: [
      ['marker :is(path, circle):not([fill="none"]), marker[id$="-crosshead"] path', 'fill', '--diagram-line'],
      ['marker :is(path, circle)', 'stroke', '--diagram-line'],
    ],
  },
};

/** For one diagram: every [selector, property, token] whose elements do not carry the token's value on this page. */
const mismatches = (page: Page, role: string, checks: Check[]) =>
  page.evaluate(
    ({role, checks}) => {
      const svg = document.querySelector(`.docusaurus-mermaid-container svg[aria-roledescription="${role}"]`);
      if (!svg) return [`no ${role} diagram on the page`];
      const probe = document.createElement('div');
      document.body.append(probe);
      const out: string[] = [];
      for (const [selector, property, token] of checks) {
        if (!getComputedStyle(document.documentElement).getPropertyValue(token).trim()) {
          out.push(`${token} is not declared`);
          continue;
        }
        probe.style.color = `var(${token})`;
        const want = getComputedStyle(probe).color;
        const elements = [...svg.querySelectorAll(selector)];
        if (elements.length === 0) out.push(`${selector}: matched nothing`);
        const wrong = elements.find((el) => getComputedStyle(el).getPropertyValue(property) !== want);
        if (wrong) out.push(`${selector} ${property}: ${getComputedStyle(wrong).getPropertyValue(property)}, want ${token} = ${want}`);
      }
      probe.remove();
      return out;
    },
    {role, checks},
  );

const openDiagrams = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(diagrams(page)).toHaveCount(2, {timeout: 20_000});
};

for (const [name, {page: path, role, checks}] of Object.entries(CHECKS)) {
  test(`0028 A3: the ${name} diagram is coloured with the diagram tokens (light)`, async ({page}) => {
    await openDiagrams(page, path);
    expect(await mismatches(page, role, checks)).toEqual([]);
  });
}

test.describe('dark mode from the first paint', () => {
  test.use({colorScheme: 'dark'});
  for (const [name, {page: path, role, checks}] of Object.entries(CHECKS)) {
    test(`0028 A4 + E4: the ${name} diagram is coloured with the dark token values`, async ({page}) => {
      await openDiagrams(page, path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      expect(await mismatches(page, role, checks)).toEqual([]);
    });
  }
});

test('0028 A4: switching to dark with the site button recolours a diagram already on screen', async ({page}) => {
  await openDiagrams(page, USER_FLOW);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const nodeFill = () => page.locator('.docusaurus-mermaid-container svg[aria-roledescription="flowchart-v2"] rect.label-container').first().evaluate((el) => getComputedStyle(el).fill);
  const light = await nodeFill();
  await page.locator('.navbar button[aria-label*="dark" i]').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(nodeFill).not.toBe(light);
  expect(await mismatches(page, CHECKS.flowchart.role, CHECKS.flowchart.checks)).toEqual([]);
});

test('0028 A5: diagram text uses the site font and every label fits inside its box', async ({page}) => {
  for (const path of [USER_FLOW, BETTING_FLOW]) {
    await openDiagrams(page, path);
    await page.evaluate(() => document.fonts.ready);
    const problems = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.fontFamily = 'var(--diagram-font)';
      document.body.append(probe);
      const want = getComputedStyle(probe).fontFamily;
      probe.remove();
      const out: string[] = [];
      if (!want.includes('Inter')) out.push(`--diagram-font resolves to ${want}`);
      for (const el of document.querySelectorAll('.docusaurus-mermaid-container svg :is(span.nodeLabel, span.edgeLabel, text.actor, text.messageText, text.noteText)')) {
        if (getComputedStyle(el).fontFamily !== want) out.push(`${el.getAttribute('class')}: ${getComputedStyle(el).fontFamily}`);
      }
      for (const node of document.querySelectorAll('.docusaurus-mermaid-container svg g.node')) {
        const shape = node.querySelector('rect, polygon, path')?.getBoundingClientRect();
        const label = node.querySelector('span.nodeLabel')?.getBoundingClientRect();
        if (shape && label && label.width > 0 && (label.left < shape.left - 1 || label.right > shape.right + 1)) {
          out.push(`label "${node.textContent?.trim().slice(0, 30)}" is ${Math.round(label.width)}px in a ${Math.round(shape.width)}px box`);
        }
      }
      return [...new Set(out)];
    });
    expect(problems, path).toEqual([]);
  }
});

test('0028 Q4: a diagram narrower than the column is centred in it', async ({page}) => {
  for (const path of [USER_FLOW, BETTING_FLOW]) {
    await openDiagrams(page, path);
    const gaps = await diagrams(page).evaluateAll((svgs) =>
      svgs.map((svg) => {
        const s = svg.getBoundingClientRect();
        const c = svg.parentElement!.getBoundingClientRect();
        return {role: svg.getAttribute('aria-roledescription'), width: s.width, column: c.width, left: s.left - c.left, right: c.right - s.right};
      }),
    );
    const narrow = gaps.filter((g) => g.width < g.column - 2);
    expect(narrow.length, `${path}: precondition, at least one narrow diagram`).toBeGreaterThan(0);
    for (const g of narrow) near(g.left, g.right, 1, `${path} ${g.role} left vs right gap`);
  }
});

test('0028 E3: a diagram wider than the column shrinks to the column width', async ({page}) => {
  await openDiagrams(page, USER_FLOW);
  const flow = await page.locator('.docusaurus-mermaid-container svg[aria-roledescription="flowchart-v2"]').evaluate((svg) => ({
    natural: (svg as SVGSVGElement).viewBox.baseVal.width,
    width: svg.getBoundingClientRect().width,
    right: svg.getBoundingClientRect().right,
    column: svg.parentElement!.getBoundingClientRect().width,
    columnRight: svg.parentElement!.getBoundingClientRect().right,
  }));
  expect(flow.natural, 'precondition: the flowchart is wider than the column').toBeGreaterThan(flow.column);
  expect(flow.width).toBeLessThanOrEqual(flow.column + 0.5);
  expect(flow.right).toBeLessThanOrEqual(flow.columnRight + 0.5);
});

test('0028 E5: on a 390px phone no diagram makes the page scroll sideways', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  for (const path of [USER_FLOW, BETTING_FLOW]) {
    await openDiagrams(page, path);
    const layout = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
      overflow: [...document.querySelectorAll('.docusaurus-mermaid-container svg')].filter((svg) => svg.getBoundingClientRect().right > svg.parentElement!.getBoundingClientRect().right + 0.5).length,
    }));
    expect(layout.scroll, path).toBeLessThanOrEqual(layout.client);
    expect(layout.overflow, path).toBe(0);
  }
});

for (const path of [USER_FLOW, BETTING_FLOW]) {
  test(`0028 A6: ${path} draws its diagrams with no console error and no request outside the site`, async ({page}) => {
    const problems = watch(page);
    await page.goto(path);
    await expect(diagrams(page)).toHaveCount(2, {timeout: 20_000});
    expect(problems).toEqual([]);
  });
}
