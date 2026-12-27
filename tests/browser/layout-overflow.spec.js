'use strict';

const { test, expect } = require('@playwright/test');

// Pages must never scroll sideways. 320px is the narrowest phone in use;
// 940px sits between the tablet and desktop price-grid breakpoints, where
// three price cards once added up to 980px.
const PAGES = [
  '/',
  '/pricing/',
  '/books/',
  '/tr/',
  '/fa/',
  '/teachers/',
  '/book-trial/',
  '/success/',
  '/noorani-qaida-classes-for-kids/',
  '/tajweed-classes-for-kids/',
  '/quran-memorization-for-kids/',
  '/ramadan-quran-classes-for-kids/',
  '/online-quran-classes-for-kids-in-australia/',
  '/online-quran-classes-for-kids-in-canada/',
  '/online-quran-classes-for-kids-in-europe/',
  '/online-quran-classes-for-kids-in-germany/',
  '/online-quran-classes-for-kids-in-sweden/',
  '/online-quran-classes-for-kids-in-the-netherlands/',
  '/online-quran-classes-for-kids-in-the-uk/',
  '/online-quran-classes-for-kids-in-the-us/',
  '/online-quran-classes-vs-apps/',
  '/female-quran-teacher-for-kids/',
  '/faq/',
  '/fa/book-trial/',
  '/fa/alman-va-oroupa/',
  '/fa/amoozesh-rokhani-quran-koodakan/',
  '/fa/hifz-quran-koodakan/',
  '/fa/ramadan/',
  '/fa/success/',
  '/fa/tajweed-koodakan/',
  '/tr/book-trial/',
  '/tr/almanya-online-kuran-dersi/',
  '/tr/cocuklar-icin-kisa-sure-ezberi/',
  '/tr/cocuklar-icin-online-elifba/',
  '/tr/cocuklar-icin-tecvid-ve-kuran-okuma/',
  '/tr/ramazan/',
  '/tr/success/',
];
const WIDTHS = [320, 390, 940, 1280];

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    const local = url.hostname === '127.0.0.1' && ['8876', '8877'].includes(url.port);
    return local ? route.continue() : route.abort('blockedbyclient');
  });
});

for (const width of WIDTHS) {
  test(`no sideways scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of PAGES) {
      await page.goto(path);
      const overflow = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
}
