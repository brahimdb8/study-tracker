// مسار تفعيل تحديث الـ SW من شاشة القراءة فقط: نسخة منتظرة، فحص عند غيابها، فشل الشبكة، والمهلة.
import { describe, expect, it, vi } from 'vitest';
import { applyPendingUpdate } from '../src/pwa/update.js';

/** حاوية Service Worker وهمية (EventTarget كافٍ لحدث controllerchange) */
function containerWith(registration) {
  const container = new EventTarget();
  container.getRegistration = vi.fn(async () => registration);
  return container;
}

/** عاملة منتظرة تُطلق controllerchange عند تفعيلها */
function workerThatActivates(container) {
  return {
    postMessage: vi.fn(() => {
      queueMicrotask(() => container.dispatchEvent(new Event('controllerchange')));
    }),
  };
}

describe('applyPendingUpdate', () => {
  it('يفعّل نسخة منتظرة ثم يعيد التحميل (بلا فحص تحديث زائد)', async () => {
    const registration = { waiting: null, update: vi.fn() };
    const container = containerWith(registration);
    const worker = workerThatActivates(container);
    registration.waiting = worker;
    const reload = vi.fn();

    const r = await applyPendingUpdate({ serviceWorker: container, timeoutMs: 200, reload });
    expect(r).toEqual({ status: 'activated' });
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(registration.update).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('إن لم توجد منتظرة يفحص ثم ينتظر ظهورها ويفعّلها', async () => {
    const registration = { waiting: null, update: vi.fn() };
    const container = containerWith(registration);
    const worker = workerThatActivates(container);
    registration.update = vi.fn(async () => { registration.waiting = worker; });
    const reload = vi.fn();

    const r = await applyPendingUpdate({ serviceWorker: container, timeoutMs: 200, reload });
    expect(r).toEqual({ status: 'activated' });
    expect(registration.update).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('فشل الفحص (بلا اتصال) يعيد offline بلا إعادة تحميل', async () => {
    const registration = { waiting: null, update: vi.fn(async () => { throw new Error('offline'); }) };
    const container = containerWith(registration);
    const reload = vi.fn();
    expect(await applyPendingUpdate({ serviceWorker: container, timeoutMs: 50, reload })).toEqual({ status: 'offline' });
    expect(reload).not.toHaveBeenCalled();
  });

  it('لا تسجيل: no-registration', async () => {
    const container = containerWith(undefined);
    expect(await applyPendingUpdate({ serviceWorker: container, timeoutMs: 50 })).toEqual({ status: 'no-registration' });
  });

  it('لا دعم serviceWorker: unsupported', async () => {
    expect(await applyPendingUpdate({ serviceWorker: null })).toEqual({ status: 'unsupported' });
  });

  it('فحص بلا نسخة جديدة: timeout بلا إعادة تحميل', async () => {
    const registration = { waiting: null, update: vi.fn(async () => {}) };
    const container = containerWith(registration);
    const reload = vi.fn();
    expect(await applyPendingUpdate({ serviceWorker: container, timeoutMs: 30, reload })).toEqual({ status: 'timeout' });
    expect(reload).not.toHaveBeenCalled();
  });

  it('نسخة منتظرة لا تُفعّل (لا controllerchange): timeout بلا إعادة تحميل', async () => {
    const registration = { waiting: null, update: vi.fn() };
    const container = containerWith(registration);
    registration.waiting = { postMessage: vi.fn() };
    const reload = vi.fn();
    expect(await applyPendingUpdate({ serviceWorker: container, timeoutMs: 30, reload })).toEqual({ status: 'timeout' });
    expect(reload).not.toHaveBeenCalled();
  });

  it('فشل getRegistration لا يرمي', async () => {
    const container = new EventTarget();
    container.getRegistration = vi.fn(async () => { throw new Error('denied'); });
    expect(await applyPendingUpdate({ serviceWorker: container, timeoutMs: 30 })).toEqual({ status: 'no-registration' });
  });
});
