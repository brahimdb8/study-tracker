// اختبار وحدة لدالة whenOfflineReady: جاهزية متأخرة، عدم الدعم، وفشل التسجيل — بلا استثناءات ولا ضجيج.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { whenOfflineReady } from '../src/pwa/register.js';

const tick = () => new Promise((resolve) => { setTimeout(resolve, 10); });

afterEach(() => { vi.restoreAllMocks(); });

describe('whenOfflineReady', () => {
  it('ينتظر الجاهزية المتأخرة ويبلّغ مرة واحدة بقيمة true', async () => {
    let resolveReady = () => {};
    const ready = new Promise((resolve) => { resolveReady = resolve; });
    const calls = [];
    whenOfflineReady((ok) => calls.push(ok), { ready });
    await tick();
    expect(calls).toEqual([]); // لا تبليغ قبل الجاهزية
    resolveReady({ active: { state: 'activated' } });
    await tick();
    expect(calls).toEqual([true]);
  });

  it('يبلّغ فوراً حين يكون التسجيل نشطاً أصلاً', async () => {
    const calls = [];
    whenOfflineReady((ok) => calls.push(ok), { ready: Promise.resolve({ active: { state: 'activated' } }) });
    await tick();
    expect(calls).toEqual([true]);
  });

  it('لا يفعل شيئاً حين لا يدعم المتصفح serviceWorker', async () => {
    const cb = vi.fn();
    const cancel = whenOfflineReady(cb, null);
    expect(typeof cancel).toBe('function');
    await tick();
    expect(cb).not.toHaveBeenCalled();
  });

  it('لا يرمي ولا يضجّ حين يفشل التسجيل (ready مرفوض)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cb = vi.fn();
    expect(() => whenOfflineReady(cb, { ready: Promise.reject(new Error('SW failed')) })).not.toThrow();
    await tick();
    expect(cb).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('لا يرمي حين لا يستقر ready أبداً (تسجيل معلّق)', async () => {
    const cb = vi.fn();
    expect(() => whenOfflineReady(cb, { ready: new Promise(() => {}) })).not.toThrow();
    await tick();
    expect(cb).not.toHaveBeenCalled();
  });

  it('الإلغاء يمنع التبليغ المتأخر', async () => {
    let resolveReady = () => {};
    const ready = new Promise((resolve) => { resolveReady = resolve; });
    const cb = vi.fn();
    const cancel = whenOfflineReady(cb, { ready });
    cancel();
    resolveReady({ active: {} });
    await tick();
    expect(cb).not.toHaveBeenCalled();
  });
});