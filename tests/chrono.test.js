import { describe, expect, it } from 'vitest';
import {
  CHRONO_MAX_BREAK_MINS, CHRONO_MAX_FOCUS_SEC, advanceChrono, calcChronoBreakMins,
  createIdleChrono, elapsedOf, getChronoView, pauseChrono, resumeChrono,
  sanitizeChronoState, setChronoNote, startChronoFocus, stopChrono,
} from '../src/core/chrono.js';

const MIN = 60_000;
const T0 = new Date(2026, 10, 13, 9, 0, 0).getTime();

describe('calcChronoBreakMins', () => {
  it('أقل من 5 دقائق: لا استراحة؛ من 5د: خُمس المدة بسقف 30د', () => {
    expect(calcChronoBreakMins(0)).toBe(0);
    expect(calcChronoBreakMins(4)).toBe(0);
    expect(calcChronoBreakMins(5)).toBe(1);
    expect(calcChronoBreakMins(25)).toBe(5);
    expect(calcChronoBreakMins(50)).toBe(10);
    expect(calcChronoBreakMins(150)).toBe(30);
    expect(calcChronoBreakMins(300)).toBe(CHRONO_MAX_BREAK_MINS);
  });
});

describe('العدّ التصاعدي والإيقاف والاستئناف', () => {
  it('البدء من idle فقط ويحسب الثواني المنقضية بدقة حتى مع القفزات الزمنية', () => {
    const s = startChronoFocus(createIdleChrono(), T0, 'math', '  مراجعة  ');
    expect(s).toMatchObject({ phase: 'focus', running: true, startedAt: T0, subject: 'math', note: '  مراجعة  ' });
    expect(startChronoFocus(s, T0 + 5000, 'other')).toBe(s);
    expect(elapsedOf(s, T0 + 25 * MIN + 15_000)).toBe(25 * 60 + 15);
    expect(elapsedOf(s, T0 + 30 * 3600_000)).toBe(CHRONO_MAX_FOCUS_SEC);
  });

  it('الإيقاف المؤقت يجمّد الوقت والاستئناف يكمل مع الحفاظ على startedAt الأول', () => {
    let s = startChronoFocus(createIdleChrono(), T0);
    s = pauseChrono(s, T0 + 10 * MIN);
    expect(elapsedOf(s, T0 + 5 * 3600_000)).toBe(10 * 60);
    expect(getChronoView(s, T0 + 5 * 3600_000).mode).toBe('paused');

    s = resumeChrono(s, T0 + 2 * 3600_000);
    expect(elapsedOf(s, T0 + 2 * 3600_000 + 15 * MIN)).toBe(25 * 60);
    expect(s.startedAt).toBe(T0);
  });

  it('التركيز المفتوح لا ينتهي تلقائياً عبر advanceChrono', () => {
    const s = startChronoFocus(createIdleChrono(), T0);
    const r = advanceChrono(s, T0 + 4 * 3600_000);
    expect(r.state).toBe(s);
    expect(r.events).toEqual([]);
  });

  it('setChronoNote تحدّث الملاحظة أثناء التركيز فقط', () => {
    const idle = createIdleChrono();
    expect(setChronoNote(idle, 'x')).toBe(idle);
    const s = setChronoNote(startChronoFocus(idle, T0), 'أ'.repeat(250));
    expect(s.note).toHaveLength(200);
  });
});

describe('الإنهاء وحساب الاستراحة التلقائية', () => {
  it('أقل من دقيقة: لا جلسة ولا استراحة', () => {
    const s = startChronoFocus(createIdleChrono(), T0, 'math', 'نص');
    const r = stopChrono(s, T0 + 59_000);
    expect(r.events).toEqual([]);
    expect(r.state).toEqual(createIdleChrono());
  });

  it('من 1 إلى 4 دقائق: تُحفظ الجلسة ويعود إلى idle بلا استراحة', () => {
    const s = startChronoFocus(createIdleChrono(), T0, 'math', '  قراءة  ');
    const r = stopChrono(s, T0 + 4 * MIN + 30_000);
    expect(r.events).toEqual([
      { type: 'focusCompleted', id: `chrono-${T0}`, minutes: 4, startedAt: T0, subject: 'math', note: 'قراءة', early: false },
    ]);
    expect(r.state).toEqual(createIdleChrono());
  });

  it('25 دقيقة: تُحفظ الجلسة وتبدأ استراحة 5 دقائق؛ وتنتهي عبر advanceChrono', () => {
    const s = startChronoFocus(createIdleChrono(), T0, 'phy', 'تمارين');
    const tStop = T0 + 25 * MIN;
    const r = stopChrono(s, tStop);
    expect(r.events[0]).toEqual({
      type: 'focusCompleted', id: `chrono-${T0}`, minutes: 25, startedAt: T0, subject: 'phy', note: 'تمارين', early: false,
    });
    expect(r.events[1]).toEqual({ type: 'phaseChanged', from: 'focus', to: 'break', at: tStop, breakMins: 5 });
    expect(r.state).toMatchObject({ phase: 'break', running: true, durationSec: 300 });
    expect(getChronoView(r.state, tStop + 2 * MIN)).toMatchObject({ displaySec: 180, mode: 'break' });

    const done = advanceChrono(r.state, tStop + 5 * MIN);
    expect(done.state).toEqual(createIdleChrono());
    expect(done.events).toEqual([{ type: 'phaseChanged', from: 'break', to: 'idle', at: tStop + 5 * MIN }]);
  });

  it('الإيقاف والاستئناف وتخطي الاستراحة', () => {
    const s = startChronoFocus(createIdleChrono(), T0);
    const brk = stopChrono(s, T0 + 50 * MIN).state; // استراحة 10د
    const paused = pauseChrono(brk, T0 + 52 * MIN);
    expect(getChronoView(paused, T0 + 99 * MIN)).toMatchObject({ mode: 'paused', displaySec: 8 * 60 });
    const resumed = resumeChrono(paused, T0 + 60 * MIN);
    expect(getChronoView(resumed, T0 + 61 * MIN).displaySec).toBe(7 * 60);

    const skipped = stopChrono(resumed, T0 + 62 * MIN);
    expect(skipped.state).toEqual(createIdleChrono());
    expect(skipped.events).toEqual([{ type: 'phaseChanged', from: 'break', to: 'idle', at: T0 + 62 * MIN }]);
  });
});

describe('sanitizeChronoState', () => {
  it('يقبل الحالات الصالحة ويرفض التالفة', () => {
    const run = { phase: 'focus', running: true, elapsedSec: 120, resumedAt: T0, startedAt: T0, subject: 'm', note: 'n' };
    expect(sanitizeChronoState(run)).toMatchObject({ phase: 'focus', elapsedSec: 120, subject: 'm', note: 'n' });
    const brk = { phase: 'break', running: false, durationSec: 300, remainingSec: 180, startedAt: T0 };
    expect(sanitizeChronoState(brk)).toMatchObject({ phase: 'break', running: false, remainingSec: 180 });

    for (const bad of [
      null, 'x', {}, { phase: 'bad' },
      { ...run, elapsedSec: -1 }, { ...run, startedAt: 'bad' }, { ...run, resumedAt: null },
      { ...brk, durationSec: 30 }, { ...brk, durationSec: 9999 }, { ...brk, remainingSec: 0 },
    ]) {
      expect(sanitizeChronoState(bad)).toBeNull();
    }
  });
});
