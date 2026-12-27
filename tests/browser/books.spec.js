'use strict';

const { test, expect } = require('@playwright/test');

const stores = { US: 'com', ES: 'es', UK: 'co.uk', DE: 'de', CA: 'ca', NL: 'nl' };
const titles = {
  'look-again': 'B0HWRR2GTL',
  'when-the-lamp-went-out': 'B0HWRZQP4P',
};
const samples = {
  'whose-bucket': ['Whose Bucket?', 'Three buckets', 'A dusty walk'],
  'the-other-end': ['The Other End', 'One little paw', 'The last cloth'],
  'wait-for-the-rain': ['Wait for the Rain', 'Thunder in a jar', 'A hungry lion?'],
  'the-sandal-signal': ['The Sandal Signal', 'The first riddle', 'Here they come'],
};
const url = '/books/?qa_reset=1&qa_pixel=stub';

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const { hostname, port } = new URL(route.request().url());
    return hostname === '127.0.0.1' && port === '8876'
      ? route.continue() : route.abort('blockedbyclient');
  });
});

test('Books keeps the trial route separate and each edition goes to its own regional listing', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Reject measurement' }).click();
  await expect(page.locator('.nav__cta')).toHaveAttribute('href', '/book-trial/');
  await expect(page.locator('nav a[aria-current="page"]')).toHaveAttribute('href', '/books/');
  await expect(page.locator('.edition')).toHaveCount(Object.keys(titles).length + Object.keys(samples).length);
  for (const [code, domain] of Object.entries(stores)) {
    await page.getByRole('combobox', { name: 'Amazon store' }).selectOption(code);
    for (const [id, asin] of Object.entries(titles)) {
      const card = page.locator('#' + id);
      await expect(card.locator('.edition__buy')).toHaveAttribute('href', 'https://www.amazon.' + domain + '/dp/' + asin);
      await expect(card.locator('[data-region]')).toHaveText(code);
      await expect.poll(() => card.locator('.edition__cover img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    }
  }
});

test('sample-only editions never inherit a store link from the previous reader', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(url);
  await page.getByRole('button', { name: 'Reject measurement' }).click();
  await page.locator('#book-store').selectOption('ES');
  await page.locator('#look-again .edition__sample summary').click();
  const reader = page.getByRole('dialog');
  await expect(reader.locator('a')).toHaveAttribute('href', 'https://www.amazon.es/dp/' + titles['look-again']);
  await page.keyboard.press('Escape');
  for (const [id, [title, first, second]] of Object.entries(samples)) {
    const book = page.locator('#' + id);
    await expect(book.locator('.edition__number')).toContainText('Sample only');
    await expect(book.locator('a[data-store], .edition__stores')).toHaveCount(0);
    const cover = book.getByRole('button', { name: 'Preview ' + title, exact: true });
    await cover.click();
    await expect(reader).toHaveAccessibleName(title);
    await expect(reader.locator('a')).toHaveCount(0);
    await expect(reader.locator('h3:visible')).toHaveText(first);
    await expect(reader.locator('.story-leaf:visible img')).toHaveJSProperty('naturalWidth', 900);
    await reader.getByRole('button', { name: 'Next scene' }).click();
    await expect(reader.locator('h3:visible')).toHaveText(second);
    await expect(reader.locator('.story-leaf:visible img')).toHaveJSProperty('naturalWidth', 900);
    await page.keyboard.press('Escape');
    await expect(cover).toBeFocused();
  }
});

test('all samples and all six stores per published title work without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    await context.route('**/*', r => new URL(r.request().url()).origin === baseURL ? r.continue() : r.abort());
    const page = await context.newPage();
    await page.goto('/books/');
    await expect(page.locator('.books__store')).toBeHidden();
    for (const id of Object.keys(samples)) {
      const book = page.locator('#' + id);
      await book.locator('.edition__sample summary').click();
      await expect(book.locator('.story-leaf:visible')).toHaveCount(2);
      await expect(book.locator('a[data-store]')).toHaveCount(0);
    }
    for (const [id, asin] of Object.entries(titles)) {
      const book = page.locator('#' + id);
      await book.locator('.edition__sample summary').click();
      await expect(book.locator('.story-leaf').first()).toBeVisible();
      await book.locator('.edition__stores summary').click();
      for (const [code, domain] of Object.entries(stores)) {
        const link = book.locator('[data-store="' + code + '"]');
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('href', 'https://www.amazon.' + domain + '/dp/' + asin);
      }
    }
  } finally {
    await context.close();
  }
});

test('sample opens by keyboard, follows the store choice and returns focus on Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await page.getByRole('button', { name: 'Reject measurement' }).click();
  await page.locator('#book-store').selectOption('ES');
  for (const [id, asin] of Object.entries(titles)) {
    const trigger = page.locator('#' + id + ' .edition__sample summary');
    await trigger.press('Enter');
    const reader = page.getByRole('dialog');
    await expect(reader).toBeVisible();
    await expect(reader.locator('.story-leaf:visible')).toHaveCount(1);
    await expect(reader.locator('.story-leaf:visible img')).toHaveJSProperty('naturalWidth', 900);
    await expect(reader.locator('a')).toHaveAttribute('href', 'https://www.amazon.es/dp/' + asin);
    await page.keyboard.press('ArrowRight');
    await expect(reader.getByRole('status')).toHaveText('2 of 2');
    await expect(reader.locator('.story-leaf:visible')).toHaveCount(1);
    await page.keyboard.press('ArrowLeft');
    await expect(reader.getByRole('status')).toHaveText('1 of 2');
    await page.keyboard.press('Escape');
    await expect(reader).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test('only consented preview and outbound actions are counted, never a sale or trial', async ({ page }) => {
  await page.goto(url);
  await page.evaluate(() => {
    document.addEventListener('click', event => {
      if (event.target.closest('a[data-store]')) event.preventDefault();
    }, true);
  });
  const events = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('qa.events') || '[]')
    .filter(entry => entry.sink === 'ga4' && entry.args[0] === 'event').map(entry => entry.args.slice(1)));
  const sample = page.locator('#look-again .edition__sample summary');
  await sample.click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('#look-again .edition__actions .edition__buy').click();
  expect(await events()).toEqual([]);
  await page.getByRole('button', { name: 'Accept measurement' }).click();
  await page.locator('#book-store').selectOption('UK');
  await sample.click();
  await page.getByRole('dialog').locator('a').click();
  await page.keyboard.press('Escape');
  await page.locator('#when-the-lamp-went-out .edition__buy').click();
  await expect.poll(events).toEqual([
    ['book_preview_open', { book_slug: 'look-again' }],
    ['book_buy_click', { book_slug: 'look-again', store_code: 'UK' }],
    ['book_buy_click', { book_slug: 'when-the-lamp-went-out', store_code: 'UK' }],
  ]);
});

test('the header and reader fit narrow phones, tablets and desktop', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Reject measurement' }).click();
  for (const width of [320, 390, 768, 819, 820, 900, 960, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, String(width)).toBeLessThanOrEqual(0);
    if (width >= 768) {
      expect(await page.locator('.nav__link').first().evaluate(a => a.getClientRects().length)).toBe(1);
    }
    await page.getByRole('button', { name: 'Preview Look Again', exact: true }).click();
    expect(await page.getByRole('dialog').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Close sample' }).click();
  }
});
