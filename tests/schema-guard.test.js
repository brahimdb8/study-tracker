// حماية البيانات من اختلاف نسخ التطبيق: مخطط أحدث، حقول وأوسمة مجهولة، اتصال IndexedDB، وحدّ نسخ التالف.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { applyAchievements, evaluateAchievements, sanitizeAchievements } from '../src/core/achievements.js';
import { newerSchemaVersion, newerSchemaVersionOf } from '../src/core/schema-guard.js';
import {
  PRE_IMPORT_BACKUP_KEY, STATE_KEY, createStore, sanitizeState,
} from '../src/core/store.js';
import { bootData } from '../src/data/boot-core.js';
import {
  DB_NAME, DB_VERSION, MIGRATED_FLAG, STORE_NAME, openDb, readAll, writeBatch,
} from '../src/data/idb-storage.js';
import { memoryStorage } from './helpers.js';

const NOW = () => new Date(2026, 10, 14, 12, 0, 0);
const sess = (id = 's1', date = '2026-11-10', minutes = 60, period = 'morning') => ({
  id, date, period, minutes, startedAt: null, source: 'manual', subject: null, note: '', createdAt: 1,
});

const v5 = (over = {}) => ({
  schemaVersion: 5,
  sessions: [sess()],
  dayMeta: {},
  subjects: [],
  dayOffs: [],
  exams: [],
  achievements: { unlocked: {} },
  plan: { versions: [{ effectiveFrom: '0000-01-01', targets: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { morningMins: 60, eveningMins: 60 }])), weeklyMins: null }] },
  settings: { trackingStart: '2026-11-01', freezesPerMonth: 2, timer: { focusMins: 25, shortMins: 5, longMins: 15, longEvery: 4, sound: true, notify: false } },
  ...over,
});

/** حالة فيها حقل مجهول في كل كائن نعيد بناءه */
function stateWithUnknown() {
  return v5({
    futureRoot: 'root',
    sessions: [{ ...sess(), futureSession: 'session' }],
    dayMeta: { '2026-11-10': { quality: 'good', futureMeta: 'meta' } },
    subjects: [{ id: 'sub1', name: 'الرياضيات', color: '#38bdf8', archived: false, futureSubject: 'subject' }],
    dayOffs: [{ id: 'off1', from: '2026-11-11', to: '2026-11-11', type: 'vacation', note: '', futureOff: 'off' }],
    exams: [{ id: 'ex1', name: 'امتحان', date: '2026-12-01', futureExam: 'exam' }],
    achievements: { unlocked: { 'future-badge': '2026-11-10' }, futureAch: 'ach' },
    plan: {
      futurePlan: 'plan',
      versions: [{
        effectiveFrom: '0000-01-01',
        targets: { 1: { morningMins: 60, eveningMins: 60, futureTarget: 'target' } },
        weeklyMins: null,
        futureVersion: 'version',
      }],
    },
    settings: {
      trackingStart: '2026-11-01', freezesPerMonth: 2, futureSetting: 'setting',
      timer: { focusMins: 25, shortMins: 5, longMins: 15, longEvery: 4, sound: true, notify: false, futureTimer: 'timer' },
    },
  });
}

/** localStorage وهمي بواجهة length/key (لاختبار الإقلاع) */
function fakeLocal(init = {}) {
  const data = new Map(Object.entries(init));
  return {
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(k) ? /** @type {string} */ (data.get(k)) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
  };
}

describe('كشف المخطط الأحدث', () => {
  it('يعيد الرقم فقط لعدد صحيح أكبر من 5', () => {
    expect(newerSchemaVersion(JSON.stringify({ schemaVersion: 6 }))).toBe(6);
    expect(newerSchemaVersion(JSON.stringify({ schemaVersion: 5 }))).toBeNull();
    expect(newerSchemaVersion('{"schemaVersion":"6"}')).toBeNull();
    expect(newerSchemaVersion('{"schemaVersion":5.5}')).toBeNull();
    expect(newerSchemaVersion('{bad')).toBeNull();
    expect(newerSchemaVersion(null)).toBeNull();
    expect(newerSchemaVersionOf({ schemaVersion: 99 })).toBe(99);
    expect(newerSchemaVersionOf([])).toBeNull();
  });

  it('sanitizeState يرفضه برسالة تحديث لا برسالة تلف', () => {
    const r = sanitizeState(v5({ schemaVersion: 6 }), '2026-11-14');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.newerSchema).toBe(6);
      expect(r.error).toMatch(/أحدث/);
    }
  });
});

describe('حفظ الحقول المجهولة', () => {
  it('تبقى في كل الكائنات بعد التنظيف، والحقول التالفة المعروفة تُسقط وحدها', () => {
    const r = sanitizeState(stateWithUnknown(), '2026-11-14');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = /** @type {any} */ (r.state);
    expect(s.futureRoot).toBe('root');
    expect(s.sessions[0].futureSession).toBe('session');
    expect(s.dayMeta['2026-11-10'].futureMeta).toBe('meta');
    expect(s.subjects[0].futureSubject).toBe('subject');
    expect(s.dayOffs[0].futureOff).toBe('off');
    expect(s.exams[0].futureExam).toBe('exam');
    expect(s.achievements.futureAch).toBe('ach');
    expect(s.plan.futurePlan).toBe('plan');
    expect(s.plan.versions[0].futureVersion).toBe('version');
    expect(s.plan.versions[0].targets[1].futureTarget).toBe('target');
    expect(s.settings.futureSetting).toBe('setting');
    expect(s.settings.timer.futureTimer).toBe('timer');
    expect(r.dropped).toBe(0);
  });

  it('تبقى بعد أول حفظ في المخزن وإعادة القراءة', () => {
    const st = memoryStorage({ [STATE_KEY]: JSON.stringify(stateWithUnknown()) });
    createStore(st, { now: NOW });
    const saved = JSON.parse(st.data[STATE_KEY]);
    expect(saved.futureRoot).toBe('root');
    expect(saved.sessions[0].futureSession).toBe('session');
    expect(saved.settings.futureSetting).toBe('setting');
    expect(saved.achievements.unlocked['future-badge']).toBe('2026-11-10');
    expect(saved.achievements.futureAch).toBe('ach');

    const again = createStore(st, { now: NOW }).getState();
    expect(/** @type {any} */ (again).futureRoot).toBe('root');
  });

  it('المفاتيح الخطرة لا تُنسخ', () => {
    const raw = JSON.parse(JSON.stringify(stateWithUnknown()));
    Object.defineProperty(raw, '__proto__', { value: { polluted: true }, enumerable: true, configurable: true, writable: true });
    const r = sanitizeState(raw, '2026-11-14');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.prototype.hasOwnProperty.call(r.state, '__proto__')).toBe(false);
    expect(/** @type {any} */ ({}).polluted).toBeUndefined();
  });
});

describe('حفظ الأوسمة المجهولة', () => {
  it('يبقى بعد applyAchievements والتقييم الكامل، لا بعد التنظيف فقط', () => {
    const state = v5({
      sessions: [],
      achievements: { unlocked: { 'future-badge': '2026-11-10', 'hours-10': '2026-11-10' } },
    });
    const before = evaluateAchievements(state, '2026-11-14');
    expect(before.earned['future-badge']).toBeUndefined(); // لا يدخل التقييم
    expect(before.earned['hours-10']).toBeUndefined();

    const r = applyAchievements(state, '2026-11-14');
    expect(r.revoked).toContain('hours-10');
    expect(r.state.achievements.unlocked['future-badge']).toBe('2026-11-10');
    expect(r.state.achievements.unlocked['hours-10']).toBeUndefined();

    const after = evaluateAchievements(r.state, '2026-11-14');
    expect(after.earned['future-badge']).toBeUndefined();
    expect(applyAchievements(r.state, '2026-11-14').state).toBe(r.state); // تطابق ولا تراكم
  });

  it('يبقى بعد حفظ كامل في المخزن', () => {
    const st = memoryStorage();
    const store = createStore(st, { now: NOW });
    store.commit({
      ...store.getState(),
      achievements: { unlocked: { 'future-badge': '2026-11-10' } },
    });
    const saved = JSON.parse(st.data[STATE_KEY]);
    expect(saved.achievements.unlocked['future-badge']).toBe('2026-11-10');
  });

  it('sanitizeAchievements يحفظ المجهول ويسقط التاريخ الفاسد والمفتاح الخطر', () => {
    const unlocked = JSON.parse('{"future-badge":"2026-11-10","bad":"2026-13-45","__proto__":"2026-11-10"}');
    const { value, dropped } = sanitizeAchievements({ unlocked });
    expect(value.unlocked).toEqual({ 'future-badge': '2026-11-10' });
    expect(dropped).toBe(2);
  });
});

describe('المخزن يرفض المخطط الأحدث', () => {
  it('createStore يرمي ولا يكتب نسخة تالف ولا يحفظ فراغاً', () => {
    const raw = JSON.stringify(v5({ schemaVersion: 6 }));
    const st = memoryStorage({ [STATE_KEY]: raw });
    expect(() => createStore(st, { now: NOW })).toThrow(/أحدث/);
    expect(st.data[STATE_KEY]).toBe(raw);
    expect(Object.keys(st.data).some((k) => k.includes('__corrupt_'))).toBe(false);
  });

  it('الاستيراد يُرفض برسالة واضحة ولا يمس الحالة', async () => {
    const st = memoryStorage();
    const store = createStore(st, { now: NOW });
    const before = JSON.stringify(store.getState());
    const res = await store.importJSON(JSON.stringify(v5({ schemaVersion: 6 })));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/أحدث/);
    expect(JSON.stringify(store.getState())).toBe(before);
    expect(st.data[PRE_IMPORT_BACKUP_KEY]).toBeUndefined();
  });

  it('reload يكتشف كتابة إصدار أحدث ويقفل المخزن بلا كتابة', () => {
    const st = memoryStorage();
    const store = createStore(st, { now: NOW });
    store.takeNotices();
    const rawNewer = JSON.stringify(v5({ schemaVersion: 6, sessions: [] }));
    st.data[STATE_KEY] = rawNewer;

    expect(store.reload()).toBe('newer');
    expect(store.commit({ ...store.getState(), sessions: [] })).toBe(false);
    expect(st.data[STATE_KEY]).toBe(rawNewer);
    expect(store.takeNotices().join(' ')).toMatch(/أحدث/);
  });
});

describe('إقلاع التخزين مع مخطط أحدث', () => {
  it('سجل IndexedDB أحدث: قراءة فقط، لا ترحيل، لا كتابة', async () => {
    const f = new IDBFactory();
    const db = await openDb(f);
    await writeBatch(db, new Map([[STATE_KEY, JSON.stringify(v5({ schemaVersion: 6 }))]]));
    db.close();

    const local = fakeLocal({ [STATE_KEY]: JSON.stringify(v5()) });
    const r = await bootData({ indexedDB: f, localStorage: local, stateKey: STATE_KEY });
    expect(r.readOnly?.version).toBe(6);
    expect(r.storage).toBeNull();
    expect(local.getItem(MIGRATED_FLAG)).toBeNull();

    const after = await readAll(await openDb(f));
    expect([...after.keys()]).toEqual([STATE_KEY]);
    expect(after.get(STATE_KEY)).toBe(JSON.stringify(v5({ schemaVersion: 6 })));
  });

  it('IndexedDB قديمة + localStorage أحدث: بوابة أيضاً ولا كتابة', async () => {
    const f = new IDBFactory();
    const db = await openDb(f);
    const idbRaw = JSON.stringify(v5());
    await writeBatch(db, new Map([[STATE_KEY, idbRaw]]));
    db.close();

    const localRaw = JSON.stringify(v5({ schemaVersion: 6, sessions: [] }));
    const local = fakeLocal({ [STATE_KEY]: localRaw });
    const r = await bootData({ indexedDB: f, localStorage: local, stateKey: STATE_KEY });
    expect(r.readOnly).toEqual({ version: 6, raw: localRaw });
    expect(r.storage).toBeNull();
    expect(local.getItem(MIGRATED_FLAG)).toBeNull();

    const after = await readAll(await openDb(f));
    expect(after.get(STATE_KEY)).toBe(idbRaw);
  });

  it('المصدران 5: يعمل طبيعياً بلا بوابة', async () => {
    const f = new IDBFactory();
    const db = await openDb(f);
    const raw = JSON.stringify(v5());
    await writeBatch(db, new Map([[STATE_KEY, raw]]));
    db.close();
    const r = await bootData({ indexedDB: f, localStorage: fakeLocal({ [STATE_KEY]: raw }), stateKey: STATE_KEY });
    expect(r.readOnly).toBeNull();
    expect(r.storage).not.toBeNull();
    expect(r.migration.status).toBe('none');
  });

  it('بلا IndexedDB ونسخة محلية أحدث: قراءة فقط', async () => {
    const raw = JSON.stringify(v5({ schemaVersion: 7 }));
    const r = await bootData({ indexedDB: undefined, localStorage: fakeLocal({ [STATE_KEY]: raw }), stateKey: STATE_KEY });
    expect(r.readOnly).toEqual({ version: 7, raw });
    expect(r.storage).toBeNull();
  });

  it('فشل فتح IndexedDB مع نسخة محلية أحدث: قراءة فقط لا fallback للكتابة', async () => {
    const raw = JSON.stringify(v5({ schemaVersion: 6 }));
    const r = await bootData({
      indexedDB: /** @type {any} */ ({ open: () => ({}) }),
      localStorage: fakeLocal({ [STATE_KEY]: raw }),
      stateKey: STATE_KEY,
      openTimeoutMs: 10,
    });
    expect(r.readOnly?.version).toBe(6);
    expect(r.storage).toBeNull();
  });
});

describe('نسخ التالف: آخر 3 فقط', () => {
  it('أربع حوادث متتابعة تُبقي 3 أحدث', () => {
    const st = memoryStorage();
    for (let i = 0; i < 4; i++) {
      st.data[STATE_KEY] = '{bad';
      createStore(st, { now: () => new Date(1000 + i) });
    }
    const keys = Object.keys(st.data).filter((k) => k.startsWith(`${STATE_KEY}__corrupt_`)).sort();
    expect(keys).toHaveLength(3);
    expect(keys).toEqual([
      `${STATE_KEY}__corrupt_1001`,
      `${STATE_KEY}__corrupt_1002`,
      `${STATE_KEY}__corrupt_1003`,
    ]);
  });

  it('خمس نسخ قديمة تُقلَّص عند الإقلاع وإن كانت الحالة سليمة', () => {
    const st = memoryStorage({
      [STATE_KEY]: JSON.stringify(v5()),
      [`${STATE_KEY}__corrupt_1`]: 'a',
      [`${STATE_KEY}__corrupt_2`]: 'b',
      [`${STATE_KEY}__corrupt_3`]: 'c',
      [`${STATE_KEY}__corrupt_4`]: 'd',
      [`${STATE_KEY}__corrupt_5`]: 'e',
    });
    createStore(st, { now: NOW });
    expect(Object.keys(st.data).filter((k) => k.includes('__corrupt_')).sort()).toEqual([
      `${STATE_KEY}__corrupt_3`,
      `${STATE_KEY}__corrupt_4`,
      `${STATE_KEY}__corrupt_5`,
    ]);
  });

  it('تخزين لا يدعم سرد المفاتيح لا يُسقط التطبيق', () => {
    const st = memoryStorage({ [STATE_KEY]: '{bad' });
    /** @type {any} */ (st).keys = undefined;
    expect(() => createStore(st, { now: NOW })).not.toThrow();
    expect(Object.keys(st.data).some((k) => k.includes('__corrupt_'))).toBe(true);
  });
});

describe('openDb: onversionchange والنجاح المتأخر', () => {
  it('onversionchange يُغلق الاتصال', async () => {
    const db = await openDb(new IDBFactory());
    expect(typeof db.onversionchange).toBe('function');
    db.onversionchange?.(/** @type {any} */ ({}));
    expect(() => db.transaction(STORE_NAME)).toThrow();
  });

  it('فتح نسخة أعلى من القاعدة يُغلق الاتصال القديم', async () => {
    const f = new IDBFactory();
    const db = await openDb(f);
    const req = f.open(DB_NAME, DB_VERSION + 1);
    await new Promise((resolve, reject) => {
      req.onupgradeneeded = () => { /* لا تغيير */ };
      req.onsuccess = () => { req.result.close(); resolve(undefined); };
      req.onerror = () => reject(req.error);
    });
    expect(() => db.transaction(STORE_NAME)).toThrow();
  });

  it('نجاح بعد انتهاء المهلة يُغلق الاتصال المتأخر ولا يتركه معلّقاً', async () => {
    const close = vi.fn();
    const fakeDb = { close };
    const req = /** @type {any} */ ({ result: fakeDb, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null });
    const factory = /** @type {any} */ ({ open: () => req });
    await expect(openDb(factory, { timeoutMs: 10 })).rejects.toThrow(/timeout/);
    req.onsuccess();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('الفتح الطبيعي يضع المعالج ولا يُغلق الاتصال', async () => {
    const db = await openDb(new IDBFactory());
    expect(typeof db.onversionchange).toBe('function');
    expect(() => db.transaction(STORE_NAME)).not.toThrow();
    db.close();
  });
});
