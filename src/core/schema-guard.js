// @ts-check
// حراسة مخطط البيانات: كشف سجل أنشأه إصدار أحدث قبل أي تنظيف أو ترقية أو كتابة.
// نقي تماماً: لا يلمس DOM ولا التخزين، ويستعمل نص JSON الخام أو الكائن المُحلَّل.
import { SCHEMA_VERSION } from './constants.js';

/**
 * هل القيمة رقم مخطط أحدث من الذي يفهمه هذا الإصدار؟
 * @param {unknown} version
 * @returns {version is number}
 */
export function isNewerSchemaVersion(version) {
  return typeof version === 'number' && Number.isInteger(version) && version > SCHEMA_VERSION;
}

/**
 * رقم المخطط الأحدث داخل كائن حالة مُحلَّل، أو null.
 * لا يحكم على صلاحية بقية البيانات: مجرد رقم صحيح أكبر من الحالي يكفي للحماية.
 * @param {unknown} value
 * @returns {number|null}
 */
export function newerSchemaVersionOf(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const version = /** @type {Record<string, any>} */ (value).schemaVersion;
  return isNewerSchemaVersion(version) ? version : null;
}

/**
 * رقم المخطط الأحدث داخل نص JSON، أو null إن كان النص غير صالح أو المخطط مدعوماً.
 * @param {unknown} rawText
 * @returns {number|null}
 */
export function newerSchemaVersion(rawText) {
  if (typeof rawText !== 'string') return null;
  let parsed;
  try { parsed = JSON.parse(rawText); } catch { return null; }
  return newerSchemaVersionOf(parsed);
}
