// خط Tajawal المضمّن: تحميله في الصفحات الخمس، وراثة SVG/الطباعة، والعمل دون اتصال، وعدم وجود طلب خارجي.
import { test, expect, gotoReady, trackErrors, waitForServiceWorker } from './fixtures.js';
import { richState } from './seed.js';

const HOME_READY = '#calendar-grid .calendar-day-btn';
const PAGES = [
  ['/index.html', HOME_READY],
  ['/analytics.html', '.chart-card svg'],
  ['/achievements.html', '#ach-groups > *'],
  ['/settings.html', '#plan-rows > *'],
  ['/print.html?from=2026-11-01&to=2026-11-15', '#report > *'],
];

test.describe('الخط المضمّن', () => {
  test.use({ seed: richState() });

  test('حارس: كل input/select/textarea/button في الصفحات الخمس يستعمل Tajawal، والاستثناء الوحيد #timer-display', async ({ page }) => {
    for (const [url, ready] of PAGES) {
      await gotoReady(page, url, ready);
      const result = await page.evaluate(() => {
        const nodes = [...document.querySelectorAll('input, select, textarea, button, #timer-display')];
        const failures = [];
        let timerFamily = null;
        for (const el of nodes) {
          const family = getComputedStyle(el).fontFamily;
          if (el.id === 'timer-display') { timerFamily = family; continue; } // الاستثناء المكتوب الوحيد
          if (!family.trim().startsWith('Tajawal')) {
            failures.push({
              tag: el.tagName.toLowerCase(),
              id: el.id || null,
              type: el.getAttribute('type'),
              cls: typeof el.className === 'string' ? el.className : '',
              family,
            });
          }
        }
        return { failures, timerFamily, count: nodes.length };
      });
      expect(result.count, url).toBeGreaterThan(0);
      expect(result.failures, url).toEqual([]);
      if (url === '/index.html') expect(result.timerFamily, url).toContain('monospace');
    }
  });

  test('Tajawal في الصفحات الخمس، والرسوم والطباعة، ومتاح دون اتصال بلا طلب خارجي', async ({ page, context }) => {
    const errors = trackErrors(page);
    const requests = [];
    page.on('request', (r) => requests.push(r.url()));

    await gotoReady(page, PAGES[0][0], PAGES[0][1]);
    await waitForServiceWorker(page);

    const info = await page.evaluate(async () => {
      await document.fonts.ready;
      const arabic = await document.fonts.load('400 16px Tajawal', 'مرحبا');
      const arabicBold = await document.fonts.load('700 16px Tajawal', 'مرحبا');
      const latin = await document.fonts.load('400 16px Tajawal', '0123456789');
      const family = getComputedStyle(document.body).fontFamily;
      const span = document.createElement('span');
      span.textContent = '📚 123';
      document.body.appendChild(span);
      const width = span.getBoundingClientRect().width;
      const spanFamily = getComputedStyle(span).fontFamily;
      span.remove();
      return {
        arabic: arabic.length,
        arabicBold: arabicBold.length,
        latin: latin.length,
        family,
        spanFamily,
        width,
        check: document.fonts.check('400 16px Tajawal'),
      };
    });
    expect(info.arabic).toBeGreaterThan(0);
    expect(info.arabicBold).toBeGreaterThan(0);
    expect(info.latin).toBeGreaterThan(0);
    expect(info.check).toBe(true);
    expect(info.family).toContain('Tajawal');
    expect(info.family).toContain('system-ui');
    expect(info.family).toContain('Emoji');
    expect(info.spanFamily).toContain('Tajawal');
    expect(info.width).toBeGreaterThan(0);

    const cachedFonts = await page.evaluate(async () => {
      const names = await caches.keys();
      const found = [];
      for (const n of names) {
        const c = await caches.open(n);
        for (const req of await c.keys()) if (req.url.endsWith('.woff2')) found.push(req.url);
      }
      return found;
    });
    expect(cachedFonts).toHaveLength(6);

    for (const [url, ready] of PAGES) {
      await gotoReady(page, url, ready);
      const pageInfo = await page.evaluate(() => ({
        family: getComputedStyle(document.body).fontFamily,
        svg: document.querySelector('.chart-card svg text')
          ? getComputedStyle(document.querySelector('.chart-card svg text')).fontFamily
          : null,
      }));
      expect(pageInfo.family, url).toContain('Tajawal');
      if (url.startsWith('/analytics')) expect(pageInfo.svg, url).toContain('Tajawal');
      expect(await page.evaluate(() => document.fonts.check('400 16px Tajawal')), url).toBe(true);
    }

    await context.setOffline(true);
    try {
      await gotoReady(page, '/index.html', HOME_READY);
      const offlineFont = await page.evaluate(async () => {
        await document.fonts.ready;
        return (await document.fonts.load('400 16px Tajawal', 'مرحبا')).length;
      });
      expect(offlineFont).toBeGreaterThan(0);
    } finally {
      await context.setOffline(false);
    }

    const fontRequests = requests.filter((u) => /\.woff2(\?|$)/.test(u));
    expect(fontRequests.length).toBeGreaterThan(0);
    for (const u of fontRequests) expect(new URL(u).origin, u).toBe(new URL(page.url()).origin);

    const externalFontRequests = requests.filter((u) => /fonts\.googleapis\.com|fonts\.gstatic\.com/.test(u));
    expect(externalFontRequests).toEqual([]);
    expect(errors, 'أخطاء console/الصفحة').toEqual([]);
  });
});
