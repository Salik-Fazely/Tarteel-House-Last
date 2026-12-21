const { test, expect } = require('@playwright/test');

test('country query params pre-select country, WhatsApp placeholder, and >=44px code helper across regional links', async ({ page }) => {
  const cases = [
    { query: 'Canada', expectedCountry: 'Canada', expectedPlaceholder: '+1 (416)', expectedPrefix: 'Use +1 prefix' },
    { query: 'Australia', expectedCountry: 'Australia', expectedPlaceholder: '+61 400', expectedPrefix: 'Use +61 prefix' },
    { query: 'United%20Kingdom', expectedCountry: 'United Kingdom', expectedPlaceholder: '+44 7700', expectedPrefix: 'Use +44 prefix' },
    { query: 'Netherlands', expectedCountry: 'Netherlands', expectedPlaceholder: '+31 6', expectedPrefix: 'Use +31 prefix' },
    { query: 'Sweden', expectedCountry: 'Sweden', expectedPlaceholder: '+46 70', expectedPrefix: 'Use +46 prefix' },
  ];

  for (const item of cases) {
    await page.goto(`/book-trial/?country=${item.query}&qa_reset=1`);
    await expect(page.locator('#country')).toHaveValue(item.expectedCountry);
    const placeholder = await page.locator('#whatsapp').getAttribute('placeholder');
    expect(placeholder).toContain(item.expectedPlaceholder);
    const helper = page.locator('#whatsapp-code-helper');
    await expect(helper).toBeVisible();
    await expect(helper).toHaveText(item.expectedPrefix);
    const box = await helper.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test('same-origin navigation from new regional and localized subpages pre-selects language and country', async ({ page }) => {
  await page.goto('/online-quran-classes-for-kids-in-the-netherlands/?qa_reset=1');
  await page.locator('a[href="/book-trial/"]').first().click();
  await expect(page).toHaveURL(/\/book-trial\/$/);
  await expect(page.locator('#country')).toHaveValue('Netherlands');

  await page.goto('/fa/tajweed-koodakan/?qa_reset=1');
  await page.locator('a[href="/fa/book-trial/"]').first().click();
  await expect(page).toHaveURL(/\/fa\/book-trial\/$/);
  await expect(page.locator('#session-language-persian')).toBeChecked();

  await page.goto('/tr/almanya-online-kuran-dersi/?qa_reset=1');
  await page.locator('a[href="/tr/book-trial/"]').first().click();
  await expect(page).toHaveURL(/\/tr\/book-trial\/$/);
  await expect(page.locator('#session-language-turkish')).toBeChecked();
  await expect(page.locator('#country')).toHaveValue('Germany');
});

for (const path of ['/ramadan-quran-classes-for-kids/', '/fa/ramadan/', '/tr/ramazan/']) {
  test(`print media reveals un-scrolled Ramadan tracker and hides chrome on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${path}?qa_reset=1`);
    await page.emulateMedia({ media: 'print' });

    const styles = await page.evaluate(() => {
      const tracker = document.getElementById('ramadan-tracker');
      const header = document.querySelector('.site-header');
      const footer = document.querySelector('.site-footer');
      const banner = document.getElementById('analytics-consent');
      return {
        trackerOpacity: tracker ? getComputedStyle(tracker).opacity : null,
        headerDisplay: header ? getComputedStyle(header).display : null,
        footerDisplay: footer ? getComputedStyle(footer).display : null,
        bannerDisplay: banner ? getComputedStyle(banner).display : null,
      };
    });

    expect(styles.trackerOpacity).toBe('1');
    expect(styles.headerDisplay).toBe('none');
    expect(styles.footerDisplay).toBe('none');
    if (styles.bannerDisplay !== null) {
      expect(styles.bannerDisplay).toBe('none');
    }
  });
}

test('Persian RTL mobile booking form prevents iOS auto-zoom, keeps BiDi isolation, and wires aria-invalid on WhatsApp error', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/fa/book-trial/?country=Germany&qa_reset=1');
  await page.getByRole('button', { name: 'رد سنجش', exact: true }).click();

  const fontSize = await page.locator('#child-name').evaluate(el => getComputedStyle(el).fontSize);
  expect(parseFloat(fontSize)).toBeGreaterThanOrEqual(16);

  await expect(page.locator('#whatsapp-help bdi[dir="ltr"]').first()).toHaveText('+49 170 000 0000');
  const helper = page.locator('#whatsapp-code-helper');
  await expect(helper).toBeVisible();
  expect((await helper.boundingBox()).height).toBeGreaterThanOrEqual(44);

  await page.locator('#child-name').fill('QA Child');
  await page.locator('#child-age').selectOption('8');
  await page.locator('label[for="quran-level-beginner"]').click();
  await page.locator('#parent-name').fill('QA Parent');
  await page.locator('#email').fill('qa.parent@example.invalid');
  await page.locator('#whatsapp').fill('0170 123 4567');
  await page.locator('label[for="preferred-day-mon"]').click();
  await page.locator('label[for="preferred-time-afternoon"]').click();
  await page.locator('#city-region').fill('Berlin');
  await page.locator('#consent').check();
  await page.locator('.trial-form__submit').click();

  await expect(page.locator('#whatsapp')).toHaveAttribute('aria-invalid', 'true');
  const describedBy = await page.locator('#whatsapp').getAttribute('aria-describedby');
  expect(describedBy).toContain('whatsapp-error');
  await expect(page.locator('#whatsapp-error')).toBeVisible();
});

test('Escape key closes the desktop language switcher and returns focus to its summary button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?qa_reset=1');
  const switcher = page.locator('.lang-switch');
  const summary = switcher.locator('.lang-switch__button');
  await summary.click();
  await expect(switcher).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(switcher).not.toHaveAttribute('open', '');
  await expect(summary).toBeFocused();
});

test('dark final-cta text links render in high-contrast ivory across regional and localized pages', async ({ page }) => {
  for (const route of [
    '/online-quran-classes-for-kids-in-the-uk/',
    '/online-quran-classes-for-kids-in-the-netherlands/',
    '/online-quran-classes-for-kids-in-sweden/',
    '/fa/alman-va-oroupa/',
    '/tr/almanya-online-kuran-dersi/',
  ]) {
    await page.goto(`${route}?qa_reset=1`);
    const link = page.locator('.final-cta .text-link').first();
    await expect(link).toBeAttached();
    const color = await link.evaluate(el => getComputedStyle(el).color);
    expect(color).toBe('rgb(245, 241, 232)');
  }
});
