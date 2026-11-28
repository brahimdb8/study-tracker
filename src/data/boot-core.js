// @ts-check
// إقلاع التخزين: يفتح IndexedDB، يحمي سجلاً من إصدار أحدث قبل أي كتابة، ثم يرحّل من localStorage إن لزم.
// كل اعتماداته تُحقن (للاختبار).
import { newerSchemaVersion } from '../core/schema-guard.js';
import { MIGRATED_FLAG, createHybridStorage, migrateFromLocal, openDb, readAll } from './idb-storage.js';

/**
 * @typedef {object} BootEnv
 * @property {IDBFactory|undefined} indexedDB
 * @property {import('../core/types.js').StorageLike & { length: number, key: (i: number) => string|null }} localStorage
 * @property {(new (name: string) => any)|undefined} [BroadcastChannel]
 * @property {string} stateKey مفتاح الحالة (STATE_KEY)
 * @property {(key: string) => void} [onRemote]
 * @property {(err: unknown) => void} [onWriteError]
 * @property {number} [openTimeoutMs]
 */

/**
 * @typedef {object} BootResult
 * @property {ReturnType<typeof createHybridStorage>|null} storage null = الرجوع إلى localStorage الافتراضي
 * @property {'idb'|'local'} backend
 * @property {string[]} notices رسائل تُعرض للمستخدم عبر المخزن
 * @property {{ status: string, keys: number }} migration
 * @property {Map<string, string>|null} existing محتوى IndexedDB بعد الترحيل
 * @property {{ version: number, raw: string }|null} readOnly سجل من إصدار أحدث: وضع قراءة فقط بلا أي كتابة
 */

export const CHANNEL_NAME = 'studyTracker:data';

/**
 * @param {BootEnv} env
 * @returns {Promise<BootResult>}
 */
export async function bootData(env) {
  /** @type {string[]} */
  const notices = [];
  const migratedBefore = (() => { try { return env.localStorage.getItem(MIGRATED_FLAG) === '1'; } catch { return false; } })();
  const localRaw = (() => { try { return env.localStorage.getItem(env.stateKey); } catch { return null; } })();
  const localNewer = newerSchemaVersion(localRaw);

  if (!env.indexedDB) {
    if (localNewer !== null) return readOnlyResult({ version: localNewer, raw: localRaw }, 'local');
    return fallback('no-idb');
  }

  /** @type {IDBDatabase|undefined} */
  let db;
  /** @type {Map<string, string>} */
  let existing;
  try {
    db = await openDb(env.indexedDB, { timeoutMs: env.openTimeoutMs });
    existing = await readAll(db);
  } catch {
    if (db) { try { db.close(); } catch { /* تجاهل */ } }
    if (localNewer !== null) return readOnlyResult({ version: localNewer, raw: localRaw }, 'local');
    return fallback('open-failed');
  }

  const idbRaw = existing.get(env.stateKey);
  if (typeof idbRaw === 'string') {
    const idbNewer = newerSchemaVersion(idbRaw);
    if (idbNewer !== null) {
      try { db.close(); } catch { /* تجاهل */ }
      return readOnlyResult({ version: idbNewer, raw: idbRaw }, 'idb');
    }
  }
  // أي مصدر أحدث يوقف التطبيق، حتى لو كان المصدر الآخر قديماً: لا نختار «الأحدث» تلقائياً
  // لأن رقم المخطط يعني التوافق لا حداثة البيانات. لا ترحيل ولا كتابة، فقط حماية السجل.
  if (localNewer !== null) {
    try { db.close(); } catch { /* تجاهل */ }
    return readOnlyResult({ version: localNewer, raw: localRaw }, 'local');
  }

  let migration = { status: 'none', keys: 0 };
  try {
    migration = await migrateFromLocal({ local: env.localStorage, db, existing, stateKey: env.stateKey });
  } catch {
    // فشل النسخ: لا نخسر شيئاً (localStorage سليم)، نعمل عليه لهذه الجلسة
    try { db.close(); } catch { /* تجاهل */ }
    return fallback('migrate-failed');
  }
  if (migration.status === 'migrated') {
    notices.push('نُقلت بياناتك إلى تخزين أوسع وأمتن في المتصفح (IndexedDB). أبقينا نسخة قديمة احتياطية، ويمكنك حذفها من الإعدادات.');
  } else if (migration.status === 'restored') {
    notices.push('كان التخزين الجديد فارغاً (ربما أخلاه المتصفح)، فاستُعيدت بياناتك من النسخة المحلية القديمة. قد تغيب آخر تعديلاتك قبل ذلك.');
  }

  /** @type {any} */
  let channel = null;
  if (env.BroadcastChannel) {
    try { channel = new env.BroadcastChannel(CHANNEL_NAME); } catch { channel = null; }
  }

  const storage = createHybridStorage({
    local: env.localStorage, initial: existing, db, channel, onWriteError: env.onWriteError, onRemote: env.onRemote,
  });
  return { storage, backend: 'idb', notices, migration, existing, readOnly: null };

  /** @param {string} reason */
  function fallback(reason) {
    if (migratedBefore) {
      notices.push('تعذّر فتح التخزين الجديد (IndexedDB) فتعمل الآن على النسخة المحلية القديمة، وقد لا تظهر أحدث بياناتك.');
    }
    return /** @type {BootResult} */ ({ storage: null, backend: 'local', notices, migration: { status: reason, keys: 0 }, existing: null, readOnly: null });
  }

  /**
   * @param {{ version: number, raw: string }} found
   * @param {'idb'|'local'} source
   * @returns {BootResult}
   */
  function readOnlyResult(found, source) {
    return /** @type {BootResult} */ ({
      storage: null,
      backend: source,
      notices,
      migration: { status: 'newer-schema', keys: 0 },
      existing: null,
      readOnly: { version: found.version, raw: found.raw },
    });
  }
}
