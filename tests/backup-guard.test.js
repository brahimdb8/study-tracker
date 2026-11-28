// نسخة الأمان قبل الاستيراد/الاستعادة: لا استبدال بلا تثبيت فعلي، ورسالة عملية، ومسار نجاح كما كان.
import { describe, expect, it } from 'vitest';
import {
  PRE_IMPORT_BACKUP_KEY, STATE_KEY, createInitialState, createStore,
} from '../src/core/store.js';
import { memoryStorage, session } from './helpers.js';

const NOW = () => new Date(2026, 10, 14, 12, 0, 0);

function importedState() {
  return {
    ...createInitialState('2026-11-14'),
    sessions: [session('2026-11-10', 'morning', 30)],
  };
}

/** تخزين يرفض الكتابة المضمونة (كما يفعل IDB عند امتلاء المساحة) */
function durableFailingStorage() {
  const st = memoryStorage();
  /** @type {any} */ (st).writeDurable = async () => { throw new Error('QuotaExceeded'); };
  return st;
}

describe('فشل نسخة الأمان قبل الاستيراد/الاستعادة', () => {
  it('الاستيراد: يرفض بوضوح ولا يبدّل الحالة ولا يكتب شيئاً', async () => {
    const st = durableFailingStorage();
    const store = createStore(st, { now: NOW });
    const before = JSON.stringify(store.getState());
    const storedBefore = st.data[STATE_KEY];
    let emitted = 0;
    store.subscribe(() => { emitted++; });

    const res = await store.importJSON(JSON.stringify(importedState()));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toMatch(/بياناتك لم تتغيّر/);
      expect(res.error).toMatch(/حرّر مساحة/);
      expect(res.error).toMatch(/صدّر نسخة احتياطية/);
    }
    expect(JSON.stringify(store.getState())).toBe(before);
    expect(st.data[STATE_KEY]).toBe(storedBefore);
    expect(st.data[PRE_IMPORT_BACKUP_KEY]).toBeUndefined();
    expect(emitted).toBe(0);
  });

  it('الاستعادة: ترفض بوضوح ولا تمس الحالة الحالية', async () => {
    const st = memoryStorage({ [PRE_IMPORT_BACKUP_KEY]: JSON.stringify(importedState()) });
    const store = createStore(st, { now: NOW });
    const before = JSON.stringify(store.getState());
    /** @type {any} */ (st).writeDurable = async () => { throw new Error('QuotaExceeded'); };

    const res = await store.swapPreImportBackup();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toMatch(/بياناتك لم تتغيّر/);
      expect(res.error).toMatch(/صدّر نسخة احتياطية/);
    }
    expect(JSON.stringify(store.getState())).toBe(before);
  });

  it('مسرح localStorage (safeWrite المتزامن) يرفض أيضاً', async () => {
    const st = memoryStorage();
    const store = createStore(st, { now: NOW });
    const original = st.setItem;
    st.setItem = (k, v) => {
      if (k === PRE_IMPORT_BACKUP_KEY) throw new Error('QuotaExceeded');
      original(k, v);
    };
    const res = await store.importJSON(JSON.stringify(importedState()));
    expect(res.ok).toBe(false);
    expect(store.getState().sessions).toHaveLength(0);
  });
});

describe('مسار النجاح كما كان', () => {
  it('الاستيراد يثبّت النسخة ثم يبدّل، والاستعادة تعيد السابق', async () => {
    const st = memoryStorage();
    const store = createStore(st, { now: NOW });
    expect((await store.importJSON(JSON.stringify(importedState()))).ok).toBe(true);
    expect(store.getState().sessions).toHaveLength(1);
    expect(st.data[PRE_IMPORT_BACKUP_KEY]).toBeTruthy();

    expect((await store.swapPreImportBackup()).ok).toBe(true);
    expect(store.getState().sessions).toHaveLength(0);
    expect(st.data[PRE_IMPORT_BACKUP_KEY]).toBeTruthy(); // قابل للتراجع مرة أخرى
  });

  it('writeDurable يُستدعى للنسخة قبل الاستبدال', async () => {
    const st = memoryStorage();
    /** @type {string[]} */
    const written = [];
    /** @type {any} */ (st).writeDurable = async (k, v) => { written.push(k); st.data[k] = v; };
    const store = createStore(st, { now: NOW });
    expect((await store.importJSON(JSON.stringify(importedState()))).ok).toBe(true);
    expect(written).toContain(PRE_IMPORT_BACKUP_KEY);
  });
});
