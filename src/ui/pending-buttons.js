// @ts-check
// بوابة صغيرة تمنع تشغيل عمليتين متزامنتين وتُعطّل أزرارها أثناء الانتظار
// (مثل الاستيراد والاستعادة اللذين ينتظران تثبيت النسخة الاحتياطية).

/**
 * @param {{ disabled: boolean }[]} buttons
 */
export function createPendingButtons(buttons) {
  let busy = false;
  return {
    isBusy: () => busy,
    /**
     * @param {() => Promise<any>} fn
     * @param {{ busyError?: string }} [opts]
     * @returns {Promise<any>}
     */
    async run(fn, { busyError = 'عملية أخرى قيد التنفيذ. انتظر قليلاً.' } = {}) {
      if (busy) return { ok: false, error: busyError };
      busy = true;
      for (const b of buttons) b.disabled = true;
      try {
        return await fn();
      } finally {
        busy = false;
        for (const b of buttons) b.disabled = false;
      }
    },
  };
}
