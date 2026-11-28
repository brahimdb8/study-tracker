// بوابة الأزرار أثناء انتظار الكتابة: تعطيل فوري، ومنع ضغطة ثانية، وإعادة التفعيل على النجاح والفشل.
import { describe, expect, it } from 'vitest';
import { createPendingButtons } from '../src/ui/pending-buttons.js';

describe('createPendingButtons', () => {
  it('يعطّل الأزرار ويمنع تشغيل عملية ثانية أثناء الانتظار', async () => {
    const buttons = [{ disabled: false }, { disabled: false }];
    const gate = createPendingButtons(buttons);
    let release = () => {};
    let calls = 0;
    const pending = new Promise((resolve) => { release = resolve; });

    const first = gate.run(async () => { calls++; return pending; });
    expect(buttons.map((b) => b.disabled)).toEqual([true, true]);

    const second = await gate.run(async () => { calls++; return { ok: true }; });
    expect(second.ok).toBe(false);
    expect(calls).toBe(1);

    release({ ok: true });
    expect(await first).toEqual({ ok: true });
    expect(buttons.map((b) => b.disabled)).toEqual([false, false]);
  });

  it('يعيد تفعيل الأزرار حتى عند الفشل', async () => {
    const buttons = [{ disabled: false }];
    const gate = createPendingButtons(buttons);
    await expect(gate.run(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(buttons[0].disabled).toBe(false);
    expect(gate.isBusy()).toBe(false);
  });
});
