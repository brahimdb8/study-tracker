// فتح منتقي التاريخ/الوقت بالنقر على أي مكان في الحقل، مع تجسس على showPicker بدل فتح النافذة الأصلية.
import { test, expect, expectNoAxeViolations, gotoReady, trackErrors } from './fixtures.js';
import { richState } from './seed.js';

const HOME_READY = '#calendar-grid .calendar-day-btn';
const SETTINGS_READY = '#plan-rows > *';

test.describe('فتح منتقي التاريخ والوقت', () => {
  test.use({ seed: richState() });

  test('كل الحقول السبعة تفتح المنتقي بالنقر، والتركيز/الكتابة لا يفتحانه', async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => {
      window.__pickerCalls = [];
      const seen = new Map();
      Object.defineProperty(HTMLInputElement.prototype, 'showPicker', {
        configurable: true,
        writable: true,
        value: function () {
          const id = this.id || this.type;
          const n = (seen.get(id) || 0) + 1;
          seen.set(id, n);
          window.__pickerCalls.push({ id: this.id, type: this.type, n });
          if (n > 1) throw new DOMException('already open', 'InvalidStateError');
        },
      });
    });

    await gotoReady(page, '/index.html', HOME_READY);
    await page.locator('#session-start').focus();
    await page.keyboard.press('Tab');
    await page.locator('#session-start').fill('12:45');
    expect(await page.locator('#session-start').inputValue()).toBe('12:45');
    expect(await page.evaluate(() => window.__pickerCalls.length)).toBe(0);

    await page.locator('#session-start').click();
    await page.locator('#session-start').click(); // نقرة ثانية: showPicker يرمي، والدالة تبتلع الخطأ
    expect(await page.evaluate(() => window.__pickerCalls.map((c) => c.id))).toEqual(['session-start', 'session-start']);
    await expectNoAxeViolations(page);

    await gotoReady(page, '/settings.html', SETTINGS_READY);
    const fields = ['#dayoff-from', '#dayoff-to', '#exam-date', '#tracking-start'];
    for (const sel of fields) {
      await page.locator(sel).click();
      await page.locator(sel).fill(sel === '#exam-date' ? '2026-12-01' : '2026-11-10');
    }
    await page.selectOption('#export-range', 'custom');
    await expect(page.locator('#export-from')).toBeVisible();
    await page.locator('#export-from').click();
    await page.locator('#export-to').click();
    const called = await page.evaluate(() => window.__pickerCalls.map((c) => c.id));
    expect(called).toEqual(['dayoff-from', 'dayoff-to', 'exam-date', 'tracking-start', 'export-from', 'export-to']);

    // تغيير القيمة يجب أن يطلق input/change كالمعتاد بعد فتح المنتقي
    await page.evaluate(() => {
      window.__dateEvents = { input: 0, change: 0 };
      const el = document.getElementById('exam-date');
      el.addEventListener('input', () => { window.__dateEvents.input++; });
      el.addEventListener('change', () => { window.__dateEvents.change++; });
    });
    await page.locator('#exam-date').fill('2026-12-02');
    await page.locator('#exam-date').press('Tab');
    const events = await page.evaluate(() => window.__dateEvents);
    expect(events.input).toBeGreaterThan(0);
    expect(events.change).toBeGreaterThan(0);
    expect(await page.locator('#exam-date').inputValue()).toBe('2026-12-02');

    await expectNoAxeViolations(page);
    expect(errors, 'أخطاء console/الصفحة').toEqual([]);
  });
});
