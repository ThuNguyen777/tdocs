import {expect, test, type Locator, type Page} from '@playwright/test';

// Issue 2026-12-16-FE-api-page-load-cards: the cards in the left column of an operation. The sample document is too plain
// to show every case, so the real Scalar gets a harder one here; markup and CSS are the site's own.

const PERSON = {
  type: 'object',
  properties: {
    name: {type: 'string'},
    address: {type: 'object', properties: {city: {type: 'string'}, geo: {type: 'object', properties: {lat: {type: 'number'}}}}},
  },
};
const json = {'application/json': {schema: PERSON}};
const HARD_DOCUMENT = {
  openapi: '3.1.0',
  info: {title: 'Hard API', version: '1'},
  tags: [{name: 'People'}],
  paths: {
    '/people/{id}': {
      put: {
        tags: ['People'],
        summary: 'Replace person',
        parameters: [
          {name: 'id', in: 'path', required: true, schema: {type: 'string'}},
          {name: 'filter', in: 'query', schema: PERSON},
        ],
        requestBody: {content: json},
        responses: {200: {description: 'OK', content: json}, 204: {description: 'Empty'}},
      },
    },
  },
};

async function openHardDocument(page: Page): Promise<Locator> {
  await page.addInitScript((content) => {
    type Scalar = {createApiReference: (element: HTMLElement, configuration: object) => unknown};
    let scalar: Scalar | undefined;
    Object.defineProperty(window, 'Scalar', {
      configurable: true,
      get: () => scalar,
      set: (real: Scalar) => (scalar = {...real, createApiReference: (element, configuration) => real.createApiReference(element, {...configuration, content})}),
    });
  }, HARD_DOCUMENT);
  await page.goto('/api');
  const operation = page.locator('section[id*="/PUT/"]');
  await expect(operation.getByRole('heading', {name: 'Replace person'})).toBeVisible({timeout: 20_000});
  return operation.locator('.operation-details');
}

const card = (details: Locator, name: string) => details.locator(':scope > div').filter({has: details.page().getByRole('heading', {name})});

const look = (locator: Locator) =>
  locator.evaluate((el) => {
    const s = getComputedStyle(el);
    const {left, right} = el.getBoundingClientRect();
    return {border: s.border, radius: s.borderRadius, padding: s.padding, background: s.backgroundColor, left, right};
  });

/** Every + / − sign that is drawn, as its distance from the inner edge of the card's left border (negative: on or over the border). */
const signInsets = (locator: Locator) =>
  locator.evaluate((el) => {
    const inner = el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).borderLeftWidth);
    return [...el.querySelectorAll('.schema-glyph')].filter((sign) => sign.getClientRects().length > 0).map((sign) => sign.getBoundingClientRect().left - inner);
  });

test('the Body block is a card like Responses, one card gap away from its neighbours', async ({page}) => {
  const details = await openHardDocument(page);
  const body = card(details, 'Body');
  expect(await look(body)).toEqual(await look(card(details, 'Responses')));
  await expect(body).toHaveCSS('border-left-width', '1px');
  await expect(body).toHaveCSS('padding-left', '16px');
  const boxes = await Promise.all(['Query Parameters', 'Body', 'Responses'].map(async (name) => (await card(details, name).boundingBox())!));
  expect(Math.round(boxes[1].y - (boxes[0].y + boxes[0].height)), 'Query Parameters → Body').toBe(16);
  expect(Math.round(boxes[2].y - (boxes[1].y + boxes[1].height)), 'Body → Responses').toBe(16);
});

test('the Body heading has the size and weight of the Responses heading', async ({page}) => {
  const details = await openHardDocument(page);
  const type = (name: string) =>
    details.getByRole('heading', {name}).evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.fontSize, s.lineHeight, s.fontWeight, s.color];
    });
  expect(await type('Body')).toEqual(await type('Responses'));
});

for (const size of [{width: 1440, height: 1086}, {width: 2560, height: 1440}, {width: 390, height: 844}]) {
  test(`at ${size.width}px every + and − sign sits inside its card, nested ones too`, async ({page}) => {
    await page.setViewportSize(size);
    const details = await openHardDocument(page);
    for (const name of ['Query Parameters', 'Body', 'Responses']) {
      const block = card(details, name);
      // On the sign itself: at phone width Scalar's fade beside the "application/json" label covers the middle of the row.
      const closed = block.locator('button[aria-expanded="false"] .schema-glyph').first();
      if (await closed.count()) await closed.click();
      const insets = await signInsets(block);
      expect(insets.length, `${name} has signs`).toBeGreaterThan(0);
      expect(Math.min(...insets), `${name}: distance of the leftmost sign from the border`).toBeGreaterThanOrEqual(4);
    }
  });
}

test('a list without + signs keeps its text under the card heading', async ({page}) => {
  const details = await openHardDocument(page);
  const block = card(details, 'Path Parameters');
  const left = (locator: Locator) => locator.evaluate((el) => el.getBoundingClientRect().left);
  expect(await left(block.getByText('id', {exact: true}).first())).toBeCloseTo(await left(block.getByRole('heading')), 0);
});
