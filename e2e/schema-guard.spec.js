// حماية البيانات من اختلاف نسخ التطبيق: شاشة مانعة في الصفحات الخمس، بلا كتابة، بلا إنترنت،
// وتنزيل النسخة الخام، ومسار تفعيل نسخة SW منتظرة.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  test, expect, dataSnapshot, expectNoAxeViolations, expectNoHorizontalScroll, gotoReady,
  storedStateRaw, trackErrors, waitForServiceWorker, writeStoredStateRaw,
} from './fixtures.js';
import { emptyState } from './seed.js';
import { serveDistCopy } from './static-server.js';

const HOME_READY = '#calendar-grid .calendar-day-btn';
const PAGES = [
  '/index.html',
  '/analytics.html',
  '/achievements.html',
  '/settings.html',
  '/print.html?from=2026-11-01&to=2026-11-15',
];

function newerStateRaw() {
  return JSON.stringify({
    schemaVersion: 6,
    sessions: [{
      id: 'future-1', date: '2026-11-10', period: 'morning', minutes: 90,
      startedAt: null, source: 'manual', subject: null, note: '', createdAt: 1, futureSession: 'keep',
    }],
    dayMeta: {},
    subjects: [],
    dayOffs: [],
    exams: [],
    achievements: { unlocked: {} },
    plan: { versions: [{ effectiveFrom: '0000-01-01', targets: {}, weeklyMins: null }] },
    settings: {
      trackingStart: '2026-11-01', freezesPerMonth: 2,
      timer: { focusMins: 25, shortMins: 5, longMins: 15, longEvery: 4, sound: true, notify: false },
      futureSetting: 'keep',
    },
    futureRoot: 'keep',
  });
}

test.describe('سجل بمخطط أحدث', () => {
  test.use({ seed: emptyState() });

  test('الصفحات الخمس تعرض «حدّث التطبيق» دون إنترنت، ولا يتغير السجل ولا أي مفتاح', async ({ page, context }) => {
    const errors = trackErrors(page);
    await gotoReady(page, '/index.html', HOME_READY);
    await waitForServiceWorker(page);

    const raw = newerStateRaw();
    await writeStoredStateRaw(page, raw);
    const before = await dataSnapshot(page);
    expect(Array.isArray(before)).toBe(true);

    await context.setOffline(true);
    try {
      for (const url of PAGES) {
        await page.goto(url, { waitUntil: 'commit' });
        await expect(page.locator('#readonly-title'), url).toContainText('حدّث التطبيق');
        await expect(page.locator('#readonly-help-title')).toBeVisible();
        expect(await page.evaluate(() => document.readyState), url).toBe('complete');
        await expectNoHorizontalScroll(page);
        await expectNoAxeViolations(page);
      }
      expect(await storedStateRaw(page)).toBe(raw);
      const after = await dataSnapshot(page);
      expect(Array.isArray(after)).toBe(true);
      expect(after).toEqual(before);
      expect(errors, 'أخطاء console/الصفحة').toEqual([]);
    } finally {
      await context.setOffline(false);
    }
  });

  test('تعارض المصدرين: IndexedDB قديمة وlocalStorage أحدث → بوابة ولا كتابة', async ({ page }) => {
    await gotoReady(page, '/index.html', HOME_READY);
    const idbRaw = await storedStateRaw(page);
    const localRaw = newerStateRaw();
    await page.evaluate((raw) => localStorage.setItem('studyTracker:v2', raw), localRaw);
    const before = await dataSnapshot(page);
    expect(Array.isArray(before)).toBe(true);

    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#readonly-title')).toBeVisible();
    await expect(page.locator('.readonly-meta')).toContainText('6');
    expect(await storedStateRaw(page)).toBe(idbRaw);
    expect(await page.evaluate(() => localStorage.getItem('studyTracker:v2'))).toBe(localRaw);
    expect(await dataSnapshot(page)).toEqual(before);
  });

  test('dataSnapshot يرفض عند فشل IndexedDB بدل null', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-dark', 'يكفي تركيب واحد لاختبار الرفض');
    await page.goto('about:blank');
    await page.evaluate(() => {
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        value: {
          open: () => {
            const req = {};
            setTimeout(() => { if (req.onerror) req.onerror(); }, 0);
            return req;
          },
        },
      });
    });
    const rejected = await dataSnapshot(page).then(() => false, () => true);
    expect(rejected).toBe(true);
  });

  test('زر تنزيل JSON يعطي النص الخام نفسه', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-dark', 'يكفي تركيب واحد للتنزيل');
    await gotoReady(page, '/index.html', HOME_READY);
    const raw = newerStateRaw();
    await writeStoredStateRaw(page, raw);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#readonly-title')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'تنزيل نسخة JSON' }).click();
    const download = await downloadPromise;
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    expect(readFileSync(/** @type {string} */ (filePath), 'utf8')).toBe(raw);
    expect(await storedStateRaw(page)).toBe(raw);
  });

  test('بلا نسخة منتظرة: تعليمات واضحة بلا اتصال', async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-dark', 'يكفي تركيب واحد لمسار التعليمات');
    await gotoReady(page, '/index.html', HOME_READY);
    await waitForServiceWorker(page);
    await writeStoredStateRaw(page, newerStateRaw());
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'commit' });
      await expect(page.locator('#readonly-title')).toBeVisible();
      await page.getByRole('button', { name: 'تحديث التطبيق الآن' }).click();
      await expect(page.locator('#readonly-status')).toContainText('لا يوجد اتصال');
    } finally {
      await context.setOffline(false);
    }
  });

  test('يفعّل نسخة Service Worker منتظرة ويعيد التحميل', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-dark', 'يكفي تركيب واحد لمسار التحديث');
    const srv = await serveDistCopy();
    try {
      await gotoReady(page, `${srv.origin}/index.html`, HOME_READY);
      await waitForServiceWorker(page);

      // نُغيّر نسخة sw.js في نسخة الخادم المعزولة كأن الموقع نُشر من جديد
      const swPath = join(srv.dir, 'sw.js');
      writeFileSync(swPath, readFileSync(swPath, 'utf8').replace(/(["'`])[0-9a-f]{12}\1/, '"e2eversion02"'));
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r && r.update()));
      await expect.poll(() => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => !!r && !!r.waiting))).toBe(true);

      const raw = newerStateRaw();
      await writeStoredStateRaw(page, raw);
      await page.reload({ waitUntil: 'commit' });
      await expect(page.locator('#readonly-title')).toBeVisible();

      const navigated = page.waitForEvent('framenavigated');
      await page.getByRole('button', { name: 'تحديث التطبيق الآن' }).click();
      await navigated;
      await expect(page.locator('#readonly-title')).toBeVisible();
      await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['st-precache-e2eversion02']);
      expect(await storedStateRaw(page)).toBe(raw);
    } finally {
      await srv.close();
    }
  });
});
