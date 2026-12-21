'use strict';

const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    const local = url.protocol === 'http:' &&
      ['127.0.0.1', 'localhost'].includes(url.hostname) &&
      ['8876', '8877'].includes(url.port);
    return local ? route.continue() : route.abort('blockedbyclient');
  });
});

test('?lang= pre-selects session_language on the local QA booking form without breaking invalid values', async ({ page }) => {
  for (const [query, expectedId] of [
    ['persian', '#session-language-persian'],
    ['turkish', '#session-language-turkish'],
    ['arabic', '#session-language-arabic'],
    ['english', '#session-language-english'],
    ['farsi', '#session-language-persian'],
    ['dari', '#session-language-persian'],
  ]) {
    await page.goto(`/book-trial/?qa_reset=1&qa_mode=success&qa_pixel=stub&lang=${query}`);
    await expect(page.locator(expectedId)).toBeChecked();
  }

  await page.goto('/book-trial/?qa_reset=1&qa_mode=success&qa_pixel=stub&lang=unknown');
  expect(await page.locator('input[name="session_language"]:checked').count()).toBe(0);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
]) {
  test(`consent banner keeps equal Accept/Reject prominence and compact layout at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/?qa_reset=1&qa_pixel=stub');

    const banner = page.locator('#analytics-consent');
    const accept = page.getByRole('button', { name: 'Accept measurement', exact: true });
    const reject = page.getByRole('button', { name: 'Reject measurement', exact: true });

    await expect(banner).toBeVisible();
    await expect(accept).toBeVisible();
    await expect(reject).toBeVisible();

    const [bannerBox, acceptBox, rejectBox] = await Promise.all([
      banner.boundingBox(),
      accept.boundingBox(),
      reject.boundingBox(),
    ]);
    expect(Math.abs(acceptBox.width - rejectBox.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(acceptBox.height - rejectBox.height)).toBeLessThanOrEqual(2);
    expect(acceptBox.height).toBeGreaterThanOrEqual(44);
    expect(rejectBox.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(acceptBox.y - rejectBox.y)).toBeLessThanOrEqual(2);

    if (viewport.width === 390) {
      expect(bannerBox.height).toBeLessThanOrEqual(240);
    }

    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test('whatsapp_click stays disabled until measurement consent is granted', async ({ page }) => {
  await page.goto('/pricing/?qa_reset=1&qa_pixel=stub');
  // Prevent opening external WhatsApp tab while exercising the real document click listener.
  await page.evaluate(() => {
    document.addEventListener('click', event => {
      if (event.target.closest('a[href^="https://wa.me/"]')) event.preventDefault();
    }, true);
  });

  const waLink = page.locator('.final-cta__secondary-link');
  await expect(waLink).toHaveAttribute('href', /^https:\/\/wa\.me\/34614494311\?text=/);
  await waLink.click();

  const beforeConsent = await page.evaluate(() =>
    JSON.parse(sessionStorage.getItem('qa.events') || '[]')
      .filter(entry => entry.sink === 'ga4' && entry.args[0] === 'event' && entry.args[1] === 'whatsapp_click'));
  expect(beforeConsent).toEqual([]);

  await page.getByRole('button', { name: 'Accept measurement', exact: true }).click();
  await waLink.click();

  await expect.poll(async () => page.evaluate(() =>
    JSON.parse(sessionStorage.getItem('qa.events') || '[]')
      .filter(entry => entry.sink === 'ga4' && entry.args[0] === 'event' && entry.args[1] === 'whatsapp_click')
      .map(entry => entry.args[2]))).toEqual([{ source_path: '/pricing/', page_language: 'en' }]);
});

test('Persian header stays in Persian and navigates to in-page Persian sections without switching to English', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/fa/?qa_reset=1&qa_pixel=stub');
  await page.getByRole('button', { name: 'رد سنجش', exact: true }).click();

  const headerText = await page.locator('header.site-header').innerText();
  expect(headerText).toContain('روند کار');
  expect(headerText).toContain('معلمان');
  expect(headerText).toContain('هزینه‌ها');
  expect(headerText).toContain('پرسش‌ها');
  expect(headerText).toContain('جلسه رایگان');
  expect(headerText).not.toContain('How It Works');
  expect(headerText).not.toContain('BOOK A FREE TRIAL');

  for (const hash of ['#ravand', '#moalleman', '#hazineha', '#porseshha']) {
    await page.locator(`header.site-header a[href="${hash}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/fa/${hash}$`));
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('fa');
  }
});

test('strict pre-consent gating loads neither GA4 nor OpenAI Pixel before acceptance or after rejection', async ({ page }) => {
  await page.goto('/book-trial/?qa_reset=1&qa_pixel=stub');
  const beforeScripts = await page.evaluate(() => [...document.scripts].map(s => s.src));
  expect(beforeScripts.some(src => src.includes('pixel.js') || src.includes('oaiq') || src.includes('gtag'))).toBe(false);

  await page.getByRole('button', { name: 'Reject measurement', exact: true }).click();
  const afterRejectScripts = await page.evaluate(() => [...document.scripts].map(s => s.src));
  expect(afterRejectScripts.some(src => src.includes('pixel.js') || src.includes('oaiq') || src.includes('gtag'))).toBe(false);

  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await page.getByRole('button', { name: 'Accept measurement', exact: true }).click();
  const afterAcceptScripts = await page.evaluate(() => [...document.scripts].map(s => s.src));
  expect(afterAcceptScripts.some(src => src.includes('pixel.js'))).toBe(true);
  expect(afterAcceptScripts.some(src => src.includes('gtag.js'))).toBe(true);
});

for (const locale of [
  { path: '/fa/', accept: 'پذیرش سنجش', reject: 'رد سنجش', dir: 'rtl' },
  { path: '/tr/', accept: 'Ölçümü kabul edin', reject: 'Ölçümü reddedin', dir: null },
]) {
  test(`localized consent banner at 390px keeps equal prominence and zero overflow on ${locale.path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${locale.path}?qa_reset=1&qa_pixel=stub`);
    const banner = page.locator('#analytics-consent');
    await expect(banner).toBeVisible();
    if (locale.dir) {
      await expect(banner).toHaveAttribute('dir', locale.dir);
    }
    const accept = page.getByRole('button', { name: locale.accept, exact: true });
    const reject = page.getByRole('button', { name: locale.reject, exact: true });
    const [bannerBox, acceptBox, rejectBox] = await Promise.all([
      banner.boundingBox(), accept.boundingBox(), reject.boundingBox(),
    ]);
    expect(Math.abs(acceptBox.width - rejectBox.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(acceptBox.height - rejectBox.height)).toBeLessThanOrEqual(2);
    expect(bannerBox.height).toBeLessThanOrEqual(260);
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

for (const flow of [
  {
    lang: 'fa',
    bookingPath: '/fa/book-trial/',
    successPath: '/fa/success/',
    acceptLabel: 'پذیرش سنجش',
    expectedDir: 'rtl',
    expectedSuccessHeading: 'درخواست شما ثبت شد',
    expectedRateLimitPattern: /تعداد درخواست/,
  },
  {
    lang: 'tr',
    bookingPath: '/tr/book-trial/',
    successPath: '/tr/success/',
    acceptLabel: 'Ölçümü kabul edin',
    expectedDir: null,
    expectedSuccessHeading: 'Başvurunuz bize ulaştı',
    expectedRateLimitPattern: /Çok fazla yeni başvuru/,
  },
]) {
  test(`${flow.lang.toUpperCase()} booking completes on localized success page with receipt-verified GA4 conversion and no ?booking= leakage`, async ({ page }) => {
    await page.goto(`${flow.bookingPath}?qa_reset=1&qa_mode=success&qa_pixel=stub`);
    if (flow.expectedDir) {
      await expect(page.locator('html')).toHaveAttribute('dir', flow.expectedDir);
    }
    await page.getByRole('button', { name: flow.acceptLabel, exact: true }).click();
    await page.locator('#child-name').fill('QA Child');
    await page.locator('#child-age').selectOption('8');
    await page.locator('label[for="quran-level-beginner"]').click();
    await page.locator('#parent-name').fill('QA Parent');
    await page.locator('#country').selectOption('Germany');
    await page.locator('#email').fill('qa.parent@example.invalid');
    await page.locator('#whatsapp').fill('+49 170 000 0000');
    await page.locator('label[for="preferred-day-mon"]').click();
    await page.locator('label[for="preferred-time-afternoon"]').click();
    await page.locator('#city-region').fill('Berlin');
    await page.locator('#consent').check();

    await page.locator('#trial-form button[type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(`${flow.successPath}$`));
    await expect(page.locator('h1')).toContainText(flow.expectedSuccessHeading);
    if (flow.expectedDir) {
      await expect(page.locator('html')).toHaveAttribute('dir', flow.expectedDir);
    }

    const qaEvents = await page.evaluate(() => JSON.parse(sessionStorage.getItem('qa.events') || '[]'));
    const confirmed = qaEvents.filter(
      entry => entry.sink === 'ga4' && entry.args[0] === 'event' && entry.args[1] === 'trial_booking_confirmed'
    );
    expect(confirmed.map(entry => entry.args[2])).toEqual([
      { source_path: flow.successPath, page_language: flow.lang },
    ]);
    const configs = qaEvents.filter(entry => entry.sink === 'ga4' && entry.args[0] === 'config');
    expect(configs.every(entry => !JSON.stringify(entry.args).includes('booking='))).toBe(true);
  });

  test(`${flow.lang.toUpperCase()} booking displays localized error text when Apps Script returns rate-limit`, async ({ page }) => {
    await page.goto(`${flow.bookingPath}?qa_reset=1&qa_mode=rate-limit&qa_pixel=stub`);
    await page.locator('#child-name').fill('QA Child');
    await page.locator('#child-age').selectOption('8');
    await page.locator('label[for="quran-level-beginner"]').click();
    await page.locator('#parent-name').fill('QA Parent');
    await page.locator('#country').selectOption('Germany');
    await page.locator('#email').fill('qa.parent@example.invalid');
    await page.locator('#whatsapp').fill('+49 170 000 0000');
    await page.locator('label[for="preferred-day-mon"]').click();
    await page.locator('label[for="preferred-time-afternoon"]').click();
    await page.locator('#city-region').fill('Berlin');
    await page.locator('#consent').check();

    await page.locator('#trial-form button[type="submit"]').click();
    await expect(page.locator('#trial-form-status')).toBeVisible();
    await expect(page.locator('#trial-form-status')).toHaveText(flow.expectedRateLimitPattern);
    await expect(page.locator('#trial-form-help')).toBeVisible();
  });
}
