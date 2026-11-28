// فتح منتقي التاريخ/الوقت: الأنواع، الحقول المعطلة، اللمس، النقر المزدوج، وعدم لمس أحداث الحقل.
import { describe, expect, it, vi } from 'vitest';
import { handleDatePickerClick, initDatePickers, openPickerForInput } from '../src/ui/date-picker.js';

/** @param {Record<string, any>} [over] */
function input(over = {}) {
  return {
    tagName: 'INPUT',
    type: 'date',
    disabled: false,
    readOnly: false,
    showPicker: vi.fn(),
    addEventListener: vi.fn(),
    ...over,
  };
}

/** @param {any} target @param {Record<string, any>} [over] */
function click(target, over = {}) {
  return {
    target,
    button: 0,
    detail: 1,
    isPrimary: true,
    pointerType: 'mouse',
    defaultPrevented: false,
    ...over,
  };
}

describe('openPickerForInput', () => {
  it('يفتح للأنواع الأربعة المدعومة', () => {
    for (const type of ['date', 'time', 'month', 'datetime-local']) {
      const el = input({ type });
      expect(openPickerForInput(el), type).toBe(true);
      expect(el.showPicker, type).toHaveBeenCalledTimes(1);
    }
  });

  it('يتجاهل الأنواع الأخرى والحقول المعطلة/للقراءة فقط', () => {
    const text = input({ type: 'text' });
    expect(openPickerForInput(text)).toBe(false);
    expect(text.showPicker).not.toHaveBeenCalled();
    for (const over of [{ disabled: true }, { readOnly: true }]) {
      const el = input(over);
      expect(openPickerForInput(el)).toBe(false);
      expect(el.showPicker).not.toHaveBeenCalled();
    }
  });

  it('لا يرمي عند غياب showPicker أو عند رميها', () => {
    const missing = input({ showPicker: undefined });
    expect(() => openPickerForInput(missing)).not.toThrow();
    expect(openPickerForInput(missing)).toBe(false);
    const throwing = input({ showPicker: vi.fn(() => { throw new Error('NotAllowedError'); }) });
    expect(() => openPickerForInput(throwing)).not.toThrow();
    expect(openPickerForInput(throwing)).toBe(false);
  });

  it('لا يضيف مستمعي input/change ولا يغيّر الحقل', () => {
    const el = input();
    openPickerForInput(el);
    expect(el.addEventListener).not.toHaveBeenCalled();
  });
});

describe('handleDatePickerClick', () => {
  it('يفتح بالفأرة، ويعتبر pointerType الغائب فأرة', () => {
    const mouse = input();
    expect(handleDatePickerClick(click(mouse))).toBe(true);
    expect(mouse.showPicker).toHaveBeenCalledTimes(1);

    const oldMouse = input();
    expect(handleDatePickerClick(click(oldMouse, { pointerType: undefined }))).toBe(true);
    expect(oldMouse.showPicker).toHaveBeenCalledTimes(1);
  });

  it('يتجاهل اللمس والقلم والزر غير الأيسر ونقر لوحة المفاتيح والحدث الممنوع', () => {
    for (const over of [
      { pointerType: 'touch' },
      { pointerType: 'pen' },
      { button: 2 },
      { detail: 0 },
      { defaultPrevented: true },
    ]) {
      const el = input();
      expect(handleDatePickerClick(click(el, over)), JSON.stringify(over)).toBe(false);
      expect(el.showPicker).not.toHaveBeenCalled();
    }
  });

  it('يصل إلى input من عنصر داخلي عبر closest', () => {
    const el = input();
    const child = { tagName: 'SPAN', closest: vi.fn(() => el) };
    expect(handleDatePickerClick(click(child))).toBe(true);
    expect(el.showPicker).toHaveBeenCalledTimes(1);
  });

  it('النقر مرتين لا يرمي ولا يكتب شيئاً في الكونسول', () => {
    const errors = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a) => { errors.push(a.join(' ')); });
    let n = 0;
    const el = input({ showPicker: vi.fn(() => { n++; if (n === 2) throw new Error('already open'); }) });
    expect(() => { handleDatePickerClick(click(el)); handleDatePickerClick(click(el)); }).not.toThrow();
    expect(n).toBe(2);
    expect(errors).toEqual([]);
    spy.mockRestore();
  });
});

describe('initDatePickers', () => {
  it('تثبّت click مرة واحدة فقط ولا تلمس focus/keydown/input/change', () => {
    const listeners = new Map();
    const doc = { addEventListener: vi.fn((type, fn) => listeners.set(type, fn)) };
    initDatePickers(doc);
    initDatePickers(doc);
    expect(doc.addEventListener).toHaveBeenCalledTimes(1);
    expect([...listeners.keys()]).toEqual(['click']);

    const el = input();
    listeners.get('click')(click(el));
    expect(el.showPicker).toHaveBeenCalledTimes(1);
  });
});
