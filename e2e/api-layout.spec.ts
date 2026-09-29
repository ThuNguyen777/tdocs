import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 0016: the API page wears the template tokens and the API mockup's shapes.
// Every selector below targets Scalar's own markup as of @scalar/api-reference 1.69.0 and lives in SEL, so an upgrade
// breaks here loudly (edge case E7): every measurement first asserts its element exists.
// Expected values come from tokens, resolved by the browser — never hard-coded colours.

// The default 1440px viewport is the Full HD type tier (src/css/tokens-responsive.css). The mockup's own type sizes apply
// from 2200px up and are checked in e2e/responsive-type.spec.ts.
const API = '/api';
const INTRO = '/docs/getting-started/introduction';
const SEL = {
  reference: '.scalar-api-reference',
  sidebar: '.scalar-api-reference aside.t-doc__sidebar',
  sidebarRow: (suffix: string) => `.scalar-api-reference aside.t-doc__sidebar li[data-sidebar-id$="${suffix}"]`,
  operation: (suffix: string) => `section[id$="${suffix}"]`,
};
const LIST_USERS = '/tag/users/GET/users';

const hydrated = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-has-hydrated', 'true', {timeout: 15_000});
async function openApi(page: Page, hash = `#tag/users/GET/users`) {
  await page.goto(`${API}${hash}`);
  await hydrated(page);
  await expect(page.locator(SEL.reference)).toHaveCount(1, {timeout: 20_000});
  await expect(page.locator(SEL.operation(LIST_USERS)).getByRole('heading', {name: 'List users'})).toBeVisible({timeout: 20_000});
}

/** The computed value a CSS value (usually `var(--token)`) resolves to for one property. */
async function resolved(page: Page, property: string, value: string): Promise<string> {
  return page.evaluate(
    ([prop, val]) => {
      const probe = document.createElement('div');
      probe.style.setProperty(prop, val);
      document.querySelector('.scalar-api-reference')!.appendChild(probe);
      const out = getComputedStyle(probe).getPropertyValue(prop);
      probe.remove();
      return out;
    },
    [property, value],
  );
}

async function style(locator: Locator, props: string[], pseudo?: string) {
  await expect(locator).toHaveCount(1);
  return locator.evaluate(
    (el, [list, pse]) => {
      const cs = getComputedStyle(el, pse as string | undefined);
      return Object.fromEntries((list as string[]).map((p) => [p, cs.getPropertyValue(p)]));
    },
    [props, pseudo] as const,
  );
}

const box = async (locator: Locator) => {
  await expect(locator).toHaveCount(1);
  return (await locator.boundingBox())!;
};

// ---------------------------------------------------------------- A1 fonts

test('A1: body and code text in the reference use the site fonts', async ({page}) => {
  await openApi(page);
  const body = await style(page.locator(SEL.operation(LIST_USERS)).locator('.operation-description p'), ['font-family']);
  expect(body['font-family']).toMatch(/^"Inter Variable"/);
  const code = await style(page.locator(SEL.operation(LIST_USERS)).locator('.request-card .scalar-code-block code').first(), ['font-family']);
  expect(code['font-family']).toMatch(/^"JetBrains Mono Variable"/);
});

// ---------------------------------------------------------------- A2 sidebar

// Issue 0018: the API sidebar wears the docs sidebar — same fill, border, width, insets, item colours and pills.
// The docs page is the reference, measured in the same browser, so a token change moves both pages together.

/** Everything the eye compares between the two sidebars, relative to the frame's left edge. */
type SidebarLook = {
  fill: string;
  borderColor: string;
  borderWidth: string;
  width: number;
  item: {inset: number; width: number; height: number; color: string; paddingLeft: string; labelOffset: number; iconSize: string; iconColor: string};
  active: {inset: number; width: number; fill: string; color: string};
  type: string;
};

async function sidebarLook(page: Page, sel: {sidebar: string; item: string; active: string}): Promise<SidebarLook> {
  for (const s of Object.values(sel)) await expect(page.locator(s)).toHaveCount(1);
  return page.evaluate((q) => {
    const frame = document.querySelector('#__docusaurus')!.getBoundingClientRect();
    const sidebar = document.querySelector(q.sidebar)!;
    const item = document.querySelector<HTMLElement>(q.item)!;
    const active = document.querySelector<HTMLElement>(q.active)!;
    const cs = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo);
    // Where the label's first letter starts: the first non-blank text node inside the link.
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.textContent!.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
    });
    const range = document.createRange();
    range.selectNodeContents(walker.nextNode()!);
    const r = (el: Element) => el.getBoundingClientRect();
    const round = (n: number) => Math.round(n * 2) / 2;
    return {
      fill: cs(sidebar).backgroundColor,
      borderColor: cs(sidebar).borderRightColor,
      borderWidth: cs(sidebar).borderRightWidth,
      width: round(r(sidebar).width),
      item: {
        inset: round(r(item).left - frame.left),
        width: round(r(item).width),
        height: round(r(item).height),
        color: cs(item).color,
        paddingLeft: cs(item).paddingLeft,
        labelOffset: round(range.getBoundingClientRect().left - r(item).left),
        iconSize: `${cs(item, '::before').width} × ${cs(item, '::before').height}`,
        iconColor: cs(item, '::before').backgroundColor,
      },
      active: {inset: round(r(active).left - frame.left), width: round(r(active).width), fill: cs(active).backgroundColor, color: cs(active).color},
      type: `${cs(item).fontSize}/${cs(item).lineHeight}/${cs(item).fontWeight}`,
    };
  }, sel);
}

const DOCS_SIDEBAR = {
  sidebar: '.theme-doc-sidebar-container',
  // Quick Start: a plain item with an icon; Introduction is the open page.
  item: '.theme-doc-sidebar-container a.menu__link[href$="/getting-started/quick-start"]',
  active: '.theme-doc-sidebar-item-link-level-2 > .menu__link--active',
};
const API_SIDEBAR = {
  sidebar: SEL.sidebar,
  // Introduction: a plain row with an icon; List users is the open operation.
  item: `${SEL.sidebarRow('/description/introduction')} > div > a`,
  active: `${SEL.sidebarRow(LIST_USERS)} > a`,
};

for (const scheme of ['light', 'dark'] as const) {
  test(`A1-A3 + E1 (${scheme}): the API sidebar measures the same as the docs sidebar — fill, border, width, inset, colours, pills`, async ({page}) => {
    await page.emulateMedia({colorScheme: scheme});
    await page.goto(INTRO);
    await hydrated(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    const docs = await sidebarLook(page, DOCS_SIDEBAR);
    // The docs values this issue was written against (issue 0007), so a change on both pages at once is not silent.
    expect({width: docs.width, inset: docs.item.inset, pill: docs.item.width, labelOffset: docs.item.labelOffset}).toEqual({
      width: 256,
      inset: 24,
      pill: 216,
      labelOffset: 46,
    });

    await openApi(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    // The open operation sits indented in its group with no icon: only its pill box and colours are compared.
    expect(await sidebarLook(page, API_SIDEBAR)).toEqual(docs);
  });
}

test('A4: the open operation has the docs green pill; items keep their type size', async ({page}) => {
  await openApi(page);
  const active = page.locator(`${SEL.sidebarRow(LIST_USERS)} > a`);
  await expect(active).toHaveAttribute('aria-current', 'page');
  const s = await style(active, ['background-color', 'color', 'font-size', 'line-height', 'font-weight', 'border-top-left-radius']);
  expect(s['background-color']).toBe(await resolved(page, 'background-color', 'var(--sidebar-item-bg-active)'));
  expect(s.color).toBe(await resolved(page, 'color', 'var(--sidebar-item-color-active)'));
  expect([s['font-size'], s['line-height'], s['font-weight']]).toEqual(['14px', '20px', '500']);
  expect(s['border-top-left-radius']).toBe('8px');
});

test('A5 + E3: the open group "Users" is grey like any item — only the open operation inside it is green', async ({page}) => {
  await openApi(page);
  await expect(page.locator(`${SEL.sidebarRow('/tag/users')} button[aria-expanded="true"]`)).toHaveCount(1);
  const users = await style(page.locator(`${SEL.sidebarRow('/tag/users')} > div > a`), ['color']);
  expect(users.color).toBe(await resolved(page, 'color', 'var(--sidebar-item-color)'));
  const operation = await style(page.locator(`${SEL.sidebarRow(LIST_USERS)} > a`), ['color']);
  expect(operation.color).toBe(await resolved(page, 'color', 'var(--sidebar-item-color-active)'));
});

test('E5: a closed group "Wallet" is grey too', async ({page}) => {
  await openApi(page);
  await expect(page.locator(`${SEL.sidebarRow('/tag/wallet')} button[aria-expanded="false"]`)).toHaveCount(1);
  const wallet = await style(page.locator(`${SEL.sidebarRow('/tag/wallet')} > div > a`), ['color']);
  expect(wallet.color).toBe(await resolved(page, 'color', 'var(--sidebar-item-color)'));
});

test('A6: hovering an API item gives the same fill as hovering a docs item', async ({page}) => {
  const fill = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.goto(INTRO);
  await hydrated(page);
  const docsItem = page.locator(DOCS_SIDEBAR.item);
  await docsItem.hover();
  await expect.poll(() => fill(docsItem)).not.toBe('rgba(0, 0, 0, 0)');
  const docsHover = await fill(docsItem);

  await openApi(page);
  const wallet = page.locator(`${SEL.sidebarRow('/tag/wallet')} > div > a`);
  await wallet.hover();
  await expect.poll(() => fill(wallet)).toBe(docsHover);
  expect(docsHover).toBe(await resolved(page, 'background-color', 'var(--sidebar-item-bg-hover)'));
});

test('E2: an API item whose label wraps grows downwards and keeps its icon on the first line', async ({page}) => {
  await openApi(page);
  const item = page.locator(API_SIDEBAR.item);
  const before = await box(item);
  await item.evaluate((el) => {
    el.querySelector<HTMLElement>('[class*="button-label"]')!.textContent = 'Introduction to every part of this reference';
  });
  const after = await box(item);
  // Precondition: the label really wraps.
  expect(after.height).toBeGreaterThan(before.height + 15);
  const row = await style(item, ['align-items']);
  const icon = await style(item, ['margin-top', 'height'], '::before');
  expect(row['align-items']).toBe('flex-start');
  // (20px line − 18px icon) / 2: the icon is centred on the first line, as on the docs sidebar.
  expect([icon['margin-top'], icon.height]).toEqual(['1px', '18px']);
});

test('Q3: Introduction and every endpoint group carry an icon from the pack', async ({page}) => {
  await openApi(page);
  for (const suffix of ['/description/introduction', '/tag/users', '/tag/wallet', '/tag/websocket']) {
    const link = page.locator(`${SEL.sidebarRow(suffix)} > a, ${SEL.sidebarRow(suffix)} > div > a`).first();
    const icon = await style(link, ['mask-image', 'width', 'height', 'background-color', 'content'], '::before');
    expect(icon['mask-image'], suffix).toContain('data:image/svg+xml;base64,');
    expect([icon.width, icon.height], suffix).toEqual(['18px', '18px']);
  }
});

test('Q3: operations inside a group have no icon', async ({page}) => {
  await openApi(page);
  const icon = await style(page.locator(`${SEL.sidebarRow(LIST_USERS)} > a`), ['content'], '::before');
  expect(icon.content).toBe('none');
});

// ---------------------------------------------------------------- A3 + A4 heading

test('A3: the operation heading starts with a GET badge in the method token colours', async ({page}) => {
  await openApi(page);
  const title = page.locator(SEL.operation(LIST_USERS)).locator('.operation-title');
  const b = await style(title, ['content', 'background-color', 'color', 'font-size', 'line-height', 'font-weight', 'padding', 'border-top-left-radius'], '::before');
  expect(b.content).toBe('"GET"');
  expect(b['background-color']).toBe(await resolved(page, 'background-color', 'var(--method-color-get)'));
  expect(b.color).toBe(await resolved(page, 'color', 'var(--badge-method-color)'));
  expect([b['font-size'], b['line-height'], b['font-weight'], b.padding, b['border-top-left-radius']]).toEqual(['16px', '16px', '700', '11px 20px', '8px']);
});

test('A3: badge (72 × 38 box: 16 line + 11 + 11, text + 20 + 20; 77 × 41 on the 2K tier) sits 16 before the title', async ({page}) => {
  await openApi(page);
  const heading = page.locator(SEL.operation(LIST_USERS)).locator('.operation-title h3');
  const title = page.locator(SEL.operation(LIST_USERS)).locator('.operation-title');
  const [h, t] = [await box(heading), await box(title)];
  const gap = await style(title, ['column-gap']);
  expect(gap['column-gap']).toBe('16px');
  // the badge is the first flex item: the heading starts after badge width + gap
  const badgeWidth = h.x - t.x - 16;
  expect(badgeWidth).toBeGreaterThanOrEqual(70);
  expect(badgeWidth).toBeLessThanOrEqual(75);
});

test('A4: title 28/36/800 in text-primary; description uses the body type token', async ({page}) => {
  await openApi(page);
  const op = page.locator(SEL.operation(LIST_USERS));
  const t = await style(op.locator('.operation-title h3'), ['font-size', 'line-height', 'font-weight', 'color']);
  expect([t['font-size'], t['line-height'], t['font-weight']]).toEqual(['28px', '36px', '800']);
  expect(t.color).toBe(await resolved(page, 'color', 'var(--color-text-primary)'));
  const d = await style(op.locator('.operation-description p'), ['font-size', 'line-height', 'font-weight', 'color']);
  expect([d['font-size'], d['line-height'], d['font-weight']]).toEqual(['15px', '24px', '400']);
  expect(d.color).toBe(await resolved(page, 'color', 'var(--color-text-body)'));
});

test('title and description span both columns; the cards sit below them in two columns 521 : 395 with a 16 gap', async ({page}) => {
  await openApi(page);
  const op = page.locator(SEL.operation(LIST_USERS));
  const [title, desc, details, examples] = [
    await box(op.locator('.operation-title')),
    await box(op.locator('.operation-description')),
    await box(op.locator('.operation-details')),
    await box(op.locator('.examples')),
  ];
  expect(desc.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(details.y).toBeGreaterThanOrEqual(desc.y + desc.height);
  expect(Math.abs(examples.y - details.y)).toBeLessThanOrEqual(1);
  expect(examples.x - (details.x + details.width)).toBeCloseTo(16, 0);
  expect(details.width / examples.width).toBeCloseTo(521 / 395, 1);
});

// ---------------------------------------------------------------- A5 cards

const detailBlock = (page: Page, heading: string) =>
  page.locator(SEL.operation(LIST_USERS)).locator('.operation-details > div').filter({has: page.getByRole('heading', {name: heading, exact: true})});

for (const heading of ['Query Parameters', 'Responses']) {
  test(`A5: "${heading}" is a card — card fill, default border, radius 8, padding 16, heading 18/28/700`, async ({page}) => {
    await openApi(page);
    const card = detailBlock(page, heading);
    const c = await style(card, ['background-color', 'border-top-color', 'border-top-width', 'border-top-left-radius', 'padding-left', 'padding-top']);
    expect(c['background-color']).toBe(await resolved(page, 'background-color', 'var(--card-bg)'));
    expect(c['border-top-color']).toBe(await resolved(page, 'border-top-color', 'var(--color-border-default)'));
    expect([c['border-top-width'], c['border-top-left-radius'], c['padding-left'], c['padding-top']]).toEqual(['1px', '8px', '16px', '16px']);
    const h = await style(card.getByRole('heading', {name: heading, exact: true}), ['font-size', 'line-height', 'font-weight', 'color']);
    expect([h['font-size'], h['line-height'], h['font-weight']]).toEqual(['18px', '28px', '700']);
    expect(h.color).toBe(await resolved(page, 'color', 'var(--color-text-primary)'));
  });
}

test('A5: the two detail cards are 16 apart', async ({page}) => {
  await openApi(page);
  const [qp, responses] = [await box(detailBlock(page, 'Query Parameters')), await box(detailBlock(page, 'Responses'))];
  expect(responses.y - (qp.y + qp.height)).toBeCloseTo(16, 0);
});

test('A5: status "200" in the response card is a green chip', async ({page}) => {
  await openApi(page);
  const tab = page.locator(SEL.operation(LIST_USERS)).locator('.response-card [role="tab"]').first();
  await expect(tab).toHaveText('Status: 200'); // "Status:" is Scalar's screen-reader-only prefix
  const c = await style(tab, ['background-color', 'color', 'font-size', 'line-height', 'font-weight', 'padding', 'border-top-left-radius']);
  expect(c['background-color']).toBe(await resolved(page, 'background-color', 'var(--status-chip-bg)'));
  expect(c.color).toBe(await resolved(page, 'color', 'var(--status-chip-color)'));
  expect([c['font-size'], c['line-height'], c['font-weight'], c.padding, c['border-top-left-radius']]).toEqual(['14px', '20px', '600', '6px 16px', '8px']);
});

// ---------------------------------------------------------------- A6 code

for (const card of ['request-card', 'response-card']) {
  test(`A6: ${card} — card border and radius, code on code-block-bg, header on code-block-header-bg`, async ({page}) => {
    await openApi(page);
    const el = page.locator(SEL.operation(LIST_USERS)).locator(`.examples .${card}`);
    const c = await style(el, ['border-top-color', 'border-top-left-radius', 'background-color']);
    expect(c['border-top-color']).toBe(await resolved(page, 'border-top-color', 'var(--color-border-default)'));
    expect(c['border-top-left-radius']).toBe('8px');
    const header = await style(el.locator('.scalar-card-header'), ['background-color']);
    expect(header['background-color']).toBe(await resolved(page, 'background-color', 'var(--code-block-header-bg)'));
    const code = await style(el.locator('.scalar-code-block').first(), ['background-color']);
    expect(code['background-color']).toBe(await resolved(page, 'background-color', 'var(--code-block-bg)'));
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`request card variables (${scheme})`, () => {
    test.use({colorScheme: scheme});
    // The request card carries Scalar's own `.dark-mode` class, and @scalar/docusaurus gives that class its own
    // variable values; the map must reach inside the card too, or its text and syntax fall back to the plugin palette.
    test(`A6 + R1: inside the request card, Scalar variables resolve to the template tokens (${scheme})`, async ({page}) => {
      await openApi(page);
      const card = page.locator(SEL.operation(LIST_USERS)).locator('.request-card');
      await expect(card).toHaveCount(1);
      const pairs: Array<[string, string]> = [
        ['--scalar-color-1', '--color-text-primary'],
        ['--scalar-color-2', '--color-text-body'],
        ['--scalar-color-3', '--color-text-secondary'],
        ['--scalar-background-1', '--color-bg-app'],
        ['--scalar-background-2', '--color-code-bg'],
        ['--scalar-background-3', '--color-code-header-bg'],
        ['--scalar-border-color', '--color-border-default'],
      ];
      const mismatches = await card.evaluate((el, list) => {
        const paint = (value: string) => {
          const probe = document.createElement('div');
          probe.style.backgroundColor = value;
          el.appendChild(probe);
          const out = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return out;
        };
        return list.map(([scalar, token]) => [scalar, paint(`var(${scalar})`), paint(`var(${token})`)]).filter(([, a, b]) => a !== b);
      }, pairs);
      expect(mismatches).toEqual([]);
    });
  });
}

test('A6: the language menu offers exactly Shell curl, JavaScript fetch, Python requests and Go', async ({page}) => {
  await openApi(page);
  await page.locator(SEL.operation(LIST_USERS)).locator('.request-card').getByRole('button', {name: /curl/i}).click();
  const options = page.getByRole('option');
  await expect(options).toHaveText(['NewRequest', 'Fetch', 'Requests', 'Curl']);
});

// ---------------------------------------------------------------- A7 hidden

test('A7: no sidebar search, no Models group, no download link', async ({page}) => {
  await openApi(page, '');
  await expect(page.locator(SEL.sidebar).getByRole('searchbox')).toHaveCount(0);
  await expect(page.locator(SEL.sidebar).getByText('Models', {exact: true})).toHaveCount(0);
  await expect(page.getByText(/Download OpenAPI Document/i)).toHaveCount(0);
});

// ---------------------------------------------------------------- A8 + E6 dark

test.describe('dark mode', () => {
  test.use({colorScheme: 'dark'});

  test('A8 + E6: scrolled mid-page, dark mode leaves no white surface and code sits on the dark code fill', async ({page}) => {
    await openApi(page);
    await page.mouse.wheel(0, 1500);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const whites = await page.locator(SEL.reference).evaluate((root) =>
      [...root.querySelectorAll('*')]
        .filter((el) => getComputedStyle(el).backgroundColor === 'rgb(255, 255, 255)' && el.getBoundingClientRect().width > 0)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`),
    );
    expect(whites).toEqual([]);
    // what the reader sees behind the reference: the first filled ancestor (the reference itself is transparent, see M8)
    const behind = await page.locator(SEL.reference).evaluate((el) => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        const bg = getComputedStyle(node).backgroundColor;
        if (bg !== 'rgba(0, 0, 0, 0)') return bg;
      }
      return 'none';
    });
    expect(behind).toBe(await resolved(page, 'background-color', 'var(--color-bg-app)'));
    const code = await style(page.locator(SEL.operation(LIST_USERS)).locator('.request-card .scalar-code-block').first(), ['background-color']);
    expect(code['background-color']).toBe(await resolved(page, 'background-color', 'var(--code-block-bg)'));
  });
});

// ---------------------------------------------------------------- collapsed groups

// User 2026-09-17: Scalar lifts "Show More" by 48px, more than the section padding here, so it sat on the operation list.
test('"Show More" of a collapsed group sits under its operation list, with the group padding below it', async ({page}) => {
  await openApi(page);
  // Scalar draws a group only once it is scrolled near the screen.
  const group = page.locator(`${SEL.reference} .tag-section-collapsed`).filter({has: page.getByRole('heading', {name: 'Wallet'})});
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, 800);
      return group.count();
    }, {timeout: 20_000})
    .toBe(1);
  await group.scrollIntoViewIfNeeded();
  const button = group.getByRole('button', {name: /Show all Wallet endpoints/});
  await expect(button).toBeVisible({timeout: 20_000});
  // the group's operation list card ("GET /wallet", "GET /wallet/transactions")
  const operations = await box(group.locator('.scalar-card'));
  const b = await box(button);
  const g = await box(group);
  const pad = Number.parseFloat(await resolved(page, 'padding-bottom', 'var(--api-section-padding-block)'));
  expect(b.y, 'button top below the operation list').toBeGreaterThanOrEqual(operations.y + operations.height + pad - 1);
  expect(Math.abs(g.y + g.height - (b.y + b.height) - pad), 'group padding under the button').toBeLessThanOrEqual(1);
});

// ---------------------------------------------------------------- A9 shell

test('A9: the grey canvas runs down both gutters for the whole page, not just the first screen', async ({page}) => {
  await openApi(page);
  const r = await page.evaluate(() => ({
    body: document.body.getBoundingClientRect().height,
    doc: document.documentElement.scrollHeight,
    bg: getComputedStyle(document.body).backgroundColor,
  }));
  expect(r.body).toBeGreaterThanOrEqual(r.doc - 1);
  expect(r.bg).toBe(await resolved(page, 'background-color', 'var(--color-bg-page)'));
});

test('M8: nothing between the content and the frame paints over the illustration', async ({page}) => {
  await openApi(page);
  const painted = await page.locator(`${SEL.reference} .references-rendered`).evaluate((el) => {
    const out: string[] = [];
    for (let node: Element | null = el; node && !node.classList.contains('main-wrapper'); node = node.parentElement) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg !== 'rgba(0, 0, 0, 0)') out.push(`${node.tagName.toLowerCase()}.${String(node.className).slice(0, 40)} ${bg}`);
    }
    return out;
  });
  expect(painted).toEqual([]);
  const illustration = await style(page.locator('.main-wrapper'), ['background-image', 'content'], '::before');
  expect(illustration['background-image']).toContain('illustration');
});

test('A9: navbar height and illustration box on /api match the docs page', async ({page}) => {
  await page.goto(INTRO);
  await hydrated(page);
  const docsNavbar = await box(page.locator('nav.navbar'));
  const footerDocs = await box(page.locator('footer.footer'));
  await openApi(page);
  expect((await box(page.locator('nav.navbar'))).height).toBe(docsNavbar.height);
  expect(docsNavbar.height).toBe(68);
  const footerApi = await box(page.locator('footer.footer'));
  expect([footerApi.x, footerApi.width, footerApi.height]).toEqual([footerDocs.x, footerDocs.width, footerDocs.height]);
});

// ---------------------------------------------------------------- edge cases

const METHODS: Array<[string, string, string]> = [
  ['/tag/users/POST/users', 'POST', 'post'],
  ['/tag/users/PATCH/users/{id}', 'PATCH', 'patch'],
  ['/tag/users/DELETE/users/{id}', 'DELETE', 'delete'],
];

for (const [suffix, label, token] of METHODS) {
  test(`E1: ${label} — sidebar label and heading badge use --method-color-${token}`, async ({page}) => {
    await openApi(page);
    const expected = await resolved(page, 'color', `var(--method-color-${token})`);
    const sideLabel = await style(page.locator(`${SEL.sidebarRow(suffix)} .sidebar-heading-type`), ['color']);
    expect(sideLabel.color).toBe(expected);
    await page.locator(`${SEL.sidebarRow(suffix)} > a`).click();
    const badge = await style(page.locator(SEL.operation(suffix)).locator('.operation-title'), ['content', 'background-color'], '::before');
    expect(badge.content).toBe(`"${label}"`);
    expect(badge['background-color']).toBe(await resolved(page, 'background-color', `var(--method-color-${token})`));
  });
}

test('E2: an operation without parameters has no empty parameter card', async ({page}) => {
  await openApi(page, '#tag/users/POST/users');
  const op = page.locator(SEL.operation('/tag/users/POST/users'));
  await expect(op.getByRole('heading', {name: 'Create user'})).toBeVisible({timeout: 20_000});
  await expect(op.getByRole('heading', {name: 'Query Parameters', exact: true})).toHaveCount(0);
  const empty = await op.locator('.operation-details > div').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height > 0 && !el.textContent!.trim()).length);
  expect(empty).toBe(0);
});

test('E3 + E4: a very long path and a long parameter description wrap inside their cards', async ({page}) => {
  await openApi(page);
  const op = page.locator(SEL.operation(LIST_USERS));
  const card = detailBlock(page, 'Query Parameters');
  const before = await box(card);
  await op.locator('.property-description p').first().evaluate((p) => (p.textContent = 'A very long description '.repeat(30)));
  await op.locator('.operation-title h3').evaluate((h) => (h.textContent = '/users/{id}/wallet/transactions/'.repeat(4)));
  const after = await box(card);
  expect(after.height).toBeGreaterThan(before.height + 40);
  expect(after.width).toBeCloseTo(before.width, 0);
  // The page's own width, not the window's: the 15px kept for the scrollbar (issue 0017) is outside it.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width);
  expect(overflow).toBe(0);
  const title = await box(op.locator('.operation-title'));
  const details = await box(op.locator('.operation-details'));
  const examples = await box(op.locator('.examples'));
  expect(title.x + title.width).toBeLessThanOrEqual(examples.x + examples.width + 1);
  expect(details.width).toBeGreaterThan(0);
});

test.describe('390px', () => {
  test.use({viewport: {width: 390, height: 844}});
  test('E5: no horizontal scroll on a phone', async ({page}) => {
    await openApi(page);
    // The page's own width, not the window's: the 15px kept for the scrollbar (issue 0017) is outside it.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.getBoundingClientRect().width);
    expect(overflow).toBe(0);
  });
});

test('E8: a keyboard-focused sidebar link shows a visible focus ring', async ({page}) => {
  await openApi(page);
  const link = page.locator(`${SEL.sidebarRow('/tag/users/POST/users')} > a`);
  await link.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  const s = await style(link, ['outline-style', 'outline-width', 'outline-color']);
  expect(s['outline-style']).not.toBe('none');
  expect(parseFloat(s['outline-width'])).toBeGreaterThanOrEqual(2);
  expect(s['outline-color']).toBe(await resolved(page, 'color', 'var(--color-brand-600)'));
});

// ---------------------------------------------------------------- A11 screenshots

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`screenshot ${scheme}`, () => {
    test.use({colorScheme: scheme});
    test(`A11: /api at 1440 × 1086 (${scheme})`, async ({page}, testInfo) => {
      await openApi(page);
      await page.screenshot({path: testInfo.outputPath(`api-${scheme}.png`)});
    });
  });
}
