// @ts-check
// شاشة الحماية عند وجود سجل أنشأه إصدار أحدث: تعرض «حدّث التطبيق» فقط،
// وتتيح تنزيل نسخة JSON خام وتفعيل نسخة Service Worker منتظرة. لا تكتب شيئاً في التخزين.
import { SCHEMA_VERSION } from '../core/constants.js';
import { applyPendingUpdate } from '../pwa/update.js';
import '../styles/tokens.css';
import '../styles/read-only-gate.css';

/** @typedef {{ version: number, raw: string }} ReadOnlyInfo */

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {string} status @returns {string} */
function updateMessage(status) {
  if (status === 'offline') return 'لا يوجد اتصال بالإنترنت الآن، ولا نسخة جديدة جاهزة على هذا الجهاز. اتصل ثم أعد المحاولة.';
  if (status === 'no-registration') return 'لم أجد تسجيل تحديث لهذا التطبيق هنا. افتحه من الموقع المنشور أو من الشاشة الرئيسية، وحدّثه ثم أعد فتح هذه الصفحة.';
  if (status === 'unsupported') return 'هذا المتصفح لا يدعم تفعيل التحديث من هذه الشاشة. أغلق التطبيق كله وافتحه بعد تحديثه.';
  if (status === 'timeout') return 'لم تجهز نسخة جديدة بعد. حدّث التطبيق من الموقع أو المتجر، ثم أعد فتح هذه الصفحة.';
  return 'لم يكتمل التحديث. أغلق التطبيق كله وافتحه من جديد بعد تحديثه.';
}

/**
 * يستبدل محتوى الصفحة بشاشة الحماية ويحجز التركيز داخل أزرارها.
 * @param {ReadOnlyInfo} info
 */
export function renderReadOnlyGate(info) {
  const appVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.9.1';
  document.title = 'حدّث التطبيق — متتبع المذاكرة';
  document.documentElement.setAttribute('data-readonly', '1');

  const main = el('main', 'readonly-gate');
  main.setAttribute('role', 'alertdialog');
  main.setAttribute('aria-modal', 'true');
  main.setAttribute('aria-labelledby', 'readonly-title');
  main.setAttribute('aria-describedby', 'readonly-desc');

  const mark = el('div', 'readonly-mark', '!');
  mark.setAttribute('aria-hidden', 'true');

  const title = el('h1', '', 'حدّث التطبيق');
  title.id = 'readonly-title';

  const desc = el('p', 'readonly-desc', 'فتحت نسخة قديمة من التطبيق على بيانات أنشأها إصدار أحدث. حمايةً لبياناتك، لن يكتب التطبيق أي شيء الآن، ولن يحذف شيئاً.');
  desc.id = 'readonly-desc';

  const meta = el('div', 'readonly-meta');
  meta.append(
    el('span', '', `إصدار التطبيق: ${appVersion}`),
    el('span', '', `مخطط البيانات: ${info.version} (هذا الإصدار يدعم حتى ${SCHEMA_VERSION})`),
  );

  const actions = el('div', 'readonly-actions');
  const updateBtn = /** @type {HTMLButtonElement} */ (el('button', 'readonly-btn readonly-btn-primary', 'تحديث التطبيق الآن'));
  updateBtn.type = 'button';
  const downloadBtn = /** @type {HTMLButtonElement} */ (el('button', 'readonly-btn readonly-btn-secondary', 'تنزيل نسخة JSON'));
  downloadBtn.type = 'button';
  actions.append(updateBtn, downloadBtn);

  const status = el('p', 'readonly-status');
  status.id = 'readonly-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const help = el('section', 'readonly-help');
  help.setAttribute('aria-labelledby', 'readonly-help-title');
  const helpTitle = el('h2', '', 'إن لم يبدأ التحديث');
  helpTitle.id = 'readonly-help-title';
  const steps = el('ol');
  for (const text of [
    'تأكد من اتصالك بالإنترنت إن أردت تفعيل نسخة جديدة.',
    'إن كان التطبيق مثبتاً، افتحه من الشاشة الرئيسية أو من قائمة التطبيقات.',
    'أغلق كل تبويبات التطبيق ثم أعد فتحها بعد وصول التحديث.',
    'لا تحذف بيانات المتصفح؛ بياناتك محفوظة في هذا الجهاز.',
  ]) steps.append(el('li', '', text));
  help.append(helpTitle, steps);

  const foot = el('p', 'readonly-foot', 'هذه الشاشة تعمل بلا إنترنت، ولا ترسل أي بيانات.');

  updateBtn.addEventListener('click', async () => {
    updateBtn.disabled = true;
    status.textContent = 'أتحقق من وجود نسخة جديدة…';
    try {
      const result = await applyPendingUpdate({ timeoutMs: 5000 });
      if (result.status === 'activated') {
        status.textContent = 'تم تفعيل النسخة الجديدة. أعيد التحميل…';
        return;
      }
      status.textContent = updateMessage(result.status);
    } catch {
      status.textContent = updateMessage('timeout');
    }
    updateBtn.disabled = false;
  });

  downloadBtn.addEventListener('click', () => {
    const blob = new Blob([info.raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-tracker-backup-schema-${info.version}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'نُزّلت نسخة خام من بياناتك. احتفظ بها حتى تحدّث التطبيق.';
  });

  main.append(mark, title, desc, meta, actions, status, help, foot);
  document.body.className = 'readonly-body';
  document.body.replaceChildren(main);
  setTimeout(() => updateBtn.focus(), 0);
}
