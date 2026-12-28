import { describe, expect, it } from 'vitest';
import { dayProgress, evaluateDay } from '../src/core/status.js';
import { PROGRESS_CLASS, STATUS_CLASS, calendarCellMeta } from '../src/ui/status-ui.js';
import { ctxFor, session } from './helpers.js';

// الأسبوع المرجعي: إثنين 2026-11-09 … أحد 2026-11-15 (الإثنين..الجمعة 120د، السبت..الأحد 300د)
const TODAY_THU = '2026-11-12';

describe('dayProgress', () => {
  it('يرجع 0% والدرجة 0 عند غياب الدراسة أو للمستقبل/قبل التتبع/الاستثنائي/الراحة', () => {
    const ctx = ctxFor([], {
      today: TODAY_THU,
      trackingStart: '2026-11-09',
      dayOffs: [{ id: 'd1', from: '2026-11-11', to: '2026-11-11', type: 'rest' }],
      plan: {
        versions: [{
          effectiveFrom: '0000-01-01',
          targets: {
            0: { morningMins: 0, eveningMins: 0 },
            1: { morningMins: 60, eveningMins: 60 },
            2: { morningMins: 60, eveningMins: 60 },
            3: { morningMins: 60, eveningMins: 60 },
            4: { morningMins: 60, eveningMins: 60 },
            5: { morningMins: 60, eveningMins: 60 },
            6: { morningMins: 60, eveningMins: 60 },
          },
        }],
      },
    });
    expect(dayProgress('2026-11-10', ctx)).toEqual({ studiedMins: 0, targetMins: 120, pct: 0, tier: 0 });
    expect(dayProgress('2026-11-13', ctx)).toEqual({ studiedMins: 0, targetMins: 0, pct: 0, tier: 0 });
    expect(dayProgress('2026-11-08', ctx)).toEqual({ studiedMins: 0, targetMins: 0, pct: 0, tier: 0 });
    expect(dayProgress('2026-11-11', ctx)).toEqual({ studiedMins: 0, targetMins: 0, pct: 0, tier: 0 });
    expect(dayProgress('2026-11-08', ctxFor([], { today: '2026-11-08', plan: ctx.plan }))).toEqual({
      studiedMins: 0, targetMins: 0, pct: 0, tier: 0,
    });
  });

  it('يصنّف الدرجات 1–49% و50–79% و80–99% و100% بدقة', () => {
    const s = [
      session('2026-11-09', 'morning', 1),    // من 120 = ~1% (لا يقل عن 1%)
      session('2026-11-10', 'morning', 60),   // من 120 = 50%
      session('2026-11-11', 'morning', 119),  // من 120 = 99% (باقي دقيقة واحدة!)
      session(TODAY_THU, 'morning', 120),     // 100%
    ];
    const ctx = ctxFor(s, { today: TODAY_THU });
    expect(dayProgress('2026-11-09', ctx)).toEqual({ studiedMins: 1, targetMins: 120, pct: 1, tier: 1 });
    expect(dayProgress('2026-11-10', ctx)).toEqual({ studiedMins: 60, targetMins: 120, pct: 50, tier: 2 });
    expect(dayProgress('2026-11-11', ctx)).toEqual({ studiedMins: 119, targetMins: 120, pct: 99, tier: 3 });
    expect(dayProgress(TODAY_THU, ctx)).toEqual({ studiedMins: 120, targetMins: 120, pct: 100, tier: 4 });
  });

  it('لا يتجاوز 99% قبل بلوغ الهدف الكامل مهما قارب', () => {
    // 299 من 300 دقيقة = 99.67% → يقرب إلى 99 وليس 100
    const s = [session('2026-11-14', 'morning', 299)];
    const ctx = ctxFor(s, { today: '2026-11-16' });
    expect(dayProgress('2026-11-14', ctx)).toEqual({ studiedMins: 299, targetMins: 300, pct: 99, tier: 3 });
  });

  it('لا يغيّر حكم evaluateDay ولا السلسلة', () => {
    const s = [session('2026-11-10', 'morning', 119)];
    const ctx = ctxFor(s, { today: TODAY_THU });
    expect(evaluateDay('2026-11-10', ctx)).toBe('failed');
    expect(dayProgress('2026-11-10', ctx).tier).toBe(3);
  });
});

describe('calendarCellMeta', () => {
  it('الأيام الفائتة 0% تبقى حمراء برمز ✕', () => {
    const m = calendarCellMeta('failed', { studiedMins: 0, targetMins: 120, pct: 0, tier: 0 });
    expect(m.className).toBe(STATUS_CLASS.failed);
    expect(m.symbol).toBe('✕');
  });

  it('الأيام الفائتة الجزئية تأخذ تدرّجها ونسبتها بدل الأحمر', () => {
    for (const [tier, pct] of [[1, 25], [2, 60], [3, 99]]) {
      const m = calendarCellMeta('failed', { studiedMins: pct, targetMins: 100, pct, tier });
      expect(m.className).toBe(PROGRESS_CLASS[tier]);
      expect(m.pct).toBe(pct);
      expect(m.symbol).toBe('');
      expect(m.label).toContain(`${pct}%`);
    }
  });

  it('اليوم الحالي (default) يتدرّج مع الدراسة ويحافظ على حياده عند 0%', () => {
    const idle = calendarCellMeta('default', { studiedMins: 0, targetMins: 120, pct: 0, tier: 0 });
    expect(idle.className).toBe(STATUS_CLASS.default);
    expect(idle.pct).toBeNull();
    expect(idle.symbol).toBe('');

    const mid = calendarCellMeta('default', { studiedMins: 60, targetMins: 120, pct: 50, tier: 2 });
    expect(mid.className).toBe(PROGRESS_CLASS[2]);
    expect(mid.pct).toBe(50);
    expect(mid.symbol).toBe('');
    expect(mid.label).toContain('50%');
  });

  it('الحالات الخاصة (معوّض، مجمّد، استثنائي، راحة، مكتمل، مستقبل) تحتفظ بألوانها ورموزها', () => {
    const partial = { studiedMins: 60, targetMins: 120, pct: 50, tier: 2 };
    for (const st of ['compensated', 'frozen', 'excused', 'rest', 'completed', 'future']) {
      const m = calendarCellMeta(st, partial);
      expect(m.className).toBe(STATUS_CLASS[st]);
    }
    expect(calendarCellMeta('compensated', partial).symbol).toBe('≈');
  });
});
