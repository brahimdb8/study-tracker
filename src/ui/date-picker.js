// @ts-check
// فتح منتقي التاريخ/الوقت الأصلي بالنقر على أي مكان في الحقل.
// يعمل بالفأرة فقط، ولا يلمس التركيز أو لوحة المفاتيح أو أحداث input/change.
const DATE_TYPES = new Set(['date', 'time', 'month', 'datetime-local']);

/**
 * يفتح منتقي الحقل إن كان مدعوماً وقابلاً للتعديل. لا يرمي أبداً.
 * @param {any} input
 * @returns {boolean} هل تمت محاولة الفتح؟
 */
export function openPickerForInput(input) {
  if (!input || typeof input !== 'object') return false;
  if (input.tagName && input.tagName !== 'INPUT') return false;
  if (!DATE_TYPES.has(input.type)) return false;
  if (input.disabled || input.readOnly) return false;
  if (typeof input.showPicker !== 'function') return false;
  try {
    input.showPicker();
    return true;
  } catch {
    // فشل الدعم، أو نافذة مفتوحة بالفعل، أو فقدان تفعيل المستخدم: نتجاهل بهدوء.
    return false;
  }
}

/**
 * معالج click المفوَّض. يتجاهل اللمس/القلم والزر غير الأيسر والنقر المولَّد بلوحة المفاتيح.
 * @param {any} event
 * @returns {boolean}
 */
export function handleDatePickerClick(event) {
  if (!event || event.defaultPrevented) return false;
  if (event.button !== undefined && event.button !== 0) return false;
  if (event.detail === 0) return false; // نقر لوحة مفاتيح/برمجي، لا نفتح تلقائياً
  const pointerType = event.pointerType;
  // undefined/'' = MouseEvent قديم؛ نعتبره فأرة. اللمس والقلم يتركهما المتصفح.
  if (pointerType === 'touch' || pointerType === 'pen') return false;
  const target = event.target;
  if (!target) return false;
  const input = target.tagName === 'INPUT'
    ? target
    : (typeof target.closest === 'function' ? target.closest('input') : null);
  return input ? openPickerForInput(input) : false;
}

/** @type {WeakSet<Document>} */
const installed = new WeakSet();

/**
 * يثبّت مستمع click مفوَّضاً مرة واحدة لكل document.
 * @param {Document} [doc]
 */
export function initDatePickers(doc = document) {
  if (!doc || installed.has(doc)) return;
  installed.add(doc);
  doc.addEventListener('click', handleDatePickerClick);
}
