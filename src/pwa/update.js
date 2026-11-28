// @ts-check
// تفعيل نسخة Service Worker منتظرة عند الطلب (زر «حدّث التطبيق» في شاشة القراءة فقط).
// لا تفعيل تلقائي: هذه الدالة تُستدعى بنقرة المستخدم فقط، ثم تُعيد التحميل مرة واحدة.

/** @typedef {{ status: 'activated'|'unsupported'|'no-registration'|'offline'|'timeout' }} UpdateResult */

/** @param {number} ms @returns {Promise<void>} */
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * ينتظر حتى تصبح هناك نسخة "waiting" بعد reg.update().
 * @param {ServiceWorkerRegistration} reg
 * @param {number} timeoutMs
 * @returns {Promise<ServiceWorker|null>}
 */
async function waitForWaiting(reg, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (reg.waiting) return reg.waiting;
    await sleep(100);
  }
  return reg.waiting || null;
}

/**
 * ينتظر تحوّل المتحكم إلى النسخة الجديدة.
 * @param {ServiceWorkerContainer} container
 * @param {number} timeoutMs
 * @returns {Promise<boolean>}
 */
function waitForControllerChange(container, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    /** @param {boolean} ok */
    const finish = (ok) => {
      if (done) return;
      done = true;
      container.removeEventListener('controllerchange', onChange);
      clearTimeout(timer);
      resolve(ok);
    };
    const onChange = () => finish(true);
    container.addEventListener('controllerchange', onChange);
    const timer = setTimeout(() => finish(false), timeoutMs);
  });
}

/** @returns {ServiceWorkerContainer|null} */
function defaultServiceWorker() {
  try { return typeof navigator !== 'undefined' ? navigator.serviceWorker : null; } catch { return null; }
}

/**
 * يفعّل النسخة المنتظرة (أو يطلب فحص تحديث أولاً إن لم توجد)، ثم يعيد التحميل.
 * كل الفشل صامت ويعيد حالة يشرحها للمستخدم؛ لا يكتب شيئاً في بيانات التطبيق.
 * @param {{
 *   serviceWorker?: ServiceWorkerContainer|null,
 *   timeoutMs?: number,
 *   reload?: () => void,
 * }} [opts]
 * @returns {Promise<UpdateResult>}
 */
export async function applyPendingUpdate({
  serviceWorker = defaultServiceWorker(),
  timeoutMs = 6000,
  reload = () => location.reload(),
} = {}) {
  if (!serviceWorker || typeof serviceWorker.getRegistration !== 'function') return { status: 'unsupported' };
  // فحص سريع: بعض المتصفحات تُنهي reg.update() بلا نتيجة دون اتصال بدل رفضه.
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { status: 'offline' };
  } catch { /* تجاهل */ }

  /** @type {ServiceWorkerRegistration|undefined} */
  let reg;
  try { reg = await serviceWorker.getRegistration(); } catch { reg = undefined; }
  if (!reg) return { status: 'no-registration' };

  let waiting = reg.waiting;
  if (!waiting) {
    // لا نسخة منتظرة: نطلب فحصاً الآن (قد يكون المستخدم متصلاً ونزل تحديث للتو).
    try { await reg.update(); } catch { return { status: 'offline' }; }
    waiting = await waitForWaiting(reg, timeoutMs);
  }
  if (!waiting) return { status: 'timeout' };

  const activated = waitForControllerChange(serviceWorker, timeoutMs);
  try { waiting.postMessage({ type: 'SKIP_WAITING' }); } catch { /* سيُعالج كمهلة */ }
  if (!(await activated)) return { status: 'timeout' };

  reload();
  return { status: 'activated' };
}
