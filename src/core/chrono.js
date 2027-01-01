// @ts-check
// آلة حالات المؤقت المفتوح (الكرنو / Flowtime) — نقية بلا DOM ولا تخزين ولا ساعة خفية: كل دالة تستقبل `now`.
//
// الأطوار:
//   'idle'   جاهز للبدء
//   'focus'  عدّ تصاعدي مفتوح (elapsedSec + الثواني منذ resumedAt أثناء running)
//   'break'  عدّ تنازلي للاستراحة المحسوبة من مدة التركيز (دقيقة لكل 5د دراسة، حد أدنى 5د دراسة، سقف 30د استراحة)
//
// أحداث:
//   { type: 'focusCompleted', id, minutes, startedAt, subject, note?, early: false }
//   { type: 'phaseChanged', from: 'focus'|'break', to: 'break'|'idle', at: number, breakMins?: number }

export const CHRONO_BREAK_DIVISOR = 5;
export const CHRONO_MIN_BREAK_FOCUS_MINS = 5;
export const CHRONO_MAX_BREAK_MINS = 30;
export const CHRONO_MAX_FOCUS_SEC = 24 * 3600;
export const MAX_CHRONO_NOTE = 200;

/** @typedef {'idle'|'focus'|'break'} ChronoPhase */
/**
 * @typedef {object} ChronoState
 * @property {ChronoPhase} phase
 * @property {boolean} running
 * @property {number} elapsedSec
 * @property {number|null} resumedAt
 * @property {number} durationSec
 * @property {number} remainingSec
 * @property {number|null} endTime
 * @property {number|null} startedAt
 * @property {string|null} subject
 * @property {string} note
 */
/**
 * @typedef {{ type: 'focusCompleted', id: string, minutes: number, startedAt: number|null, subject: string|null, note?: string, early: boolean }
 *   | { type: 'phaseChanged', from: 'focus'|'break', to: 'break'|'idle', at: number, breakMins?: number }} ChronoEvent
 */

/** @type {ChronoPhase[]} */
export const CHRONO_PHASES = ['idle', 'focus', 'break'];

/** @param {unknown} v @returns {string} */
const cleanNote = (v) => (typeof v === 'string' ? v.slice(0, MAX_CHRONO_NOTE) : '');

/** @returns {ChronoState} */
export function createIdleChrono() {
  return {
    phase: 'idle',
    running: false,
    elapsedSec: 0,
    resumedAt: null,
    durationSec: 0,
    remainingSec: 0,
    endTime: null,
    startedAt: null,
    subject: null,
    note: '',
  };
}

// مدة الاستراحة بالدقائق مقابل دقائق التركيز (0 إن قلت الدراسة عن 5 دقائق)
/** @param {number} focusMinutes @returns {number} */
export function calcChronoBreakMins(focusMinutes) {
  if (!Number.isFinite(focusMinutes) || focusMinutes < CHRONO_MIN_BREAK_FOCUS_MINS) return 0;
  return Math.min(CHRONO_MAX_BREAK_MINS, Math.max(1, Math.floor(focusMinutes / CHRONO_BREAK_DIVISOR)));
}

/** @param {ChronoState} state @param {number} now @returns {number} */
export function elapsedOf(state, now) {
  if (state.phase !== 'focus') return 0;
  if (!state.running || state.resumedAt === null) return Math.min(CHRONO_MAX_FOCUS_SEC, state.elapsedSec);
  const delta = Math.max(0, Math.floor((now - state.resumedAt) / 1000));
  return Math.min(CHRONO_MAX_FOCUS_SEC, state.elapsedSec + delta);
}

/** @param {ChronoState} state @param {number} now @returns {number} */
export function remainingBreakOf(state, now) {
  if (state.phase !== 'break') return 0;
  if (!state.running || state.endTime === null) return state.remainingSec;
  return Math.max(0, Math.ceil((state.endTime - now) / 1000));
}

/**
 * @param {ChronoState} state
 * @param {number} now
 * @param {unknown} [subject]
 * @param {unknown} [note]
 * @returns {ChronoState}
 */
export function startChronoFocus(state, now, subject = null, note = '') {
  if (state.phase !== 'idle') return state;
  return {
    ...createIdleChrono(),
    phase: 'focus',
    running: true,
    elapsedSec: 0,
    resumedAt: now,
    startedAt: now,
    subject: typeof subject === 'string' ? subject : null,
    note: cleanNote(note),
  };
}

/** @param {ChronoState} state @param {unknown} note @returns {ChronoState} */
export function setChronoNote(state, note) {
  if (state.phase !== 'focus') return state;
  const next = cleanNote(note);
  return next === state.note ? state : { ...state, note: next };
}

/** @param {ChronoState} state @param {number} now @returns {ChronoState} */
export function pauseChrono(state, now) {
  if (state.phase === 'idle' || !state.running) return state;
  if (state.phase === 'focus') {
    return { ...state, running: false, elapsedSec: elapsedOf(state, now), resumedAt: null };
  }
  return { ...state, running: false, remainingSec: remainingBreakOf(state, now), endTime: null };
}

/** @param {ChronoState} state @param {number} now @returns {ChronoState} */
export function resumeChrono(state, now) {
  if (state.phase === 'idle' || state.running) return state;
  if (state.phase === 'focus') {
    return { ...state, running: true, resumedAt: now };
  }
  return { ...state, running: true, endTime: now + state.remainingSec * 1000 };
}

// يقدّم الاستراحة فقط؛ التركيز المفتوح لا ينتهي تلقائياً أبداً
/** @param {ChronoState} state @param {number} now @returns {{ state: ChronoState, events: ChronoEvent[] }} */
export function advanceChrono(state, now) {
  if (state.phase === 'break' && state.running && state.endTime !== null && now >= state.endTime) {
    return {
      state: createIdleChrono(),
      events: [{ type: 'phaseChanged', from: 'break', to: 'idle', at: state.endTime }],
    };
  }
  return { state, events: [] };
}

// إنهاء التركيز (يحفظ الجلسة إن بلغت دقيقة ويبدأ الاستراحة إن استُحقت) أو تخطي الاستراحة
/** @param {ChronoState} state @param {number} now @returns {{ state: ChronoState, events: ChronoEvent[] }} */
export function stopChrono(state, now) {
  if (state.phase === 'idle') return { state, events: [] };

  if (state.phase === 'focus') {
    const elapsed = elapsedOf(state, now);
    const minutes = Math.min(1440, Math.floor(elapsed / 60));
    /** @type {ChronoEvent[]} */
    const events = [];
    if (minutes >= 1) {
      const note = state.note.trim();
      events.push({
        type: 'focusCompleted',
        id: `chrono-${state.startedAt}`,
        minutes,
        startedAt: state.startedAt,
        subject: state.subject,
        ...(note ? { note } : {}),
        early: false,
      });
    }
    const breakMins = calcChronoBreakMins(minutes);
    if (breakMins > 0) {
      const sec = breakMins * 60;
      const nextState = {
        ...createIdleChrono(),
        phase: /** @type {'break'} */ ('break'),
        running: true,
        durationSec: sec,
        remainingSec: sec,
        endTime: now + sec * 1000,
        startedAt: now,
      };
      events.push({ type: 'phaseChanged', from: 'focus', to: 'break', at: now, breakMins });
      return { state: nextState, events };
    }
    return { state: createIdleChrono(), events };
  }

  return {
    state: createIdleChrono(),
    events: [{ type: 'phaseChanged', from: 'break', to: 'idle', at: now }],
  };
}

/** @param {ChronoState} state @param {number} now */
export function getChronoView(state, now) {
  if (state.phase === 'idle') {
    return {
      mode: /** @type {'idle'} */ ('idle'),
      phase: /** @type {'idle'} */ ('idle'),
      running: false,
      displaySec: 0,
      progress: 0,
      focusMinutes: 0,
      suggestedBreakMins: 0,
      subject: null,
      note: '',
    };
  }
  if (state.phase === 'focus') {
    const elapsed = elapsedOf(state, now);
    const focusMinutes = Math.floor(elapsed / 60);
    const ringCycle = elapsed % 3600;
    const progress = elapsed > 0 && ringCycle === 0 ? 1 : ringCycle / 3600;
    return {
      mode: state.running ? /** @type {'focus'} */ ('focus') : /** @type {'paused'} */ ('paused'),
      phase: /** @type {'focus'} */ ('focus'),
      running: state.running,
      displaySec: elapsed,
      progress,
      focusMinutes,
      suggestedBreakMins: calcChronoBreakMins(focusMinutes),
      subject: state.subject,
      note: state.note,
    };
  }
  const rem = remainingBreakOf(state, now);
  const progress = state.durationSec > 0 ? Math.min(1, Math.max(0, 1 - rem / state.durationSec)) : 0;
  return {
    mode: state.running ? /** @type {'break'} */ ('break') : /** @type {'paused'} */ ('paused'),
    phase: /** @type {'break'} */ ('break'),
    running: state.running,
    displaySec: rem,
    progress,
    focusMinutes: 0,
    suggestedBreakMins: Math.round(state.durationSec / 60),
    subject: null,
    note: '',
  };
}

/**
 * @param {Record<string, any>|null|undefined} raw مدخل غير موثوق (JSON مخزَّن)
 * @returns {ChronoState|null}
 */
export function sanitizeChronoState(raw) {
  if (!raw || typeof raw !== 'object' || !CHRONO_PHASES.includes(raw.phase)) return null;
  if (raw.phase === 'idle') return createIdleChrono();

  if (raw.phase === 'focus') {
    if (!Number.isFinite(raw.startedAt)) return null;
    if (!Number.isInteger(raw.elapsedSec) || raw.elapsedSec < 0 || raw.elapsedSec > CHRONO_MAX_FOCUS_SEC) return null;
    const base = {
      ...createIdleChrono(),
      phase: /** @type {'focus'} */ ('focus'),
      elapsedSec: raw.elapsedSec,
      startedAt: raw.startedAt,
      subject: typeof raw.subject === 'string' ? raw.subject : null,
      note: cleanNote(raw.note),
    };
    if (raw.running === true) {
      if (!Number.isFinite(raw.resumedAt)) return null;
      return { ...base, running: true, resumedAt: raw.resumedAt };
    }
    return { ...base, running: false, resumedAt: null };
  }

  // phase === 'break'
  const dur = raw.durationSec;
  if (!Number.isInteger(dur) || dur < 60 || dur > CHRONO_MAX_BREAK_MINS * 60) return null;
  if (!Number.isFinite(raw.startedAt)) return null;
  const base = {
    ...createIdleChrono(),
    phase: /** @type {'break'} */ ('break'),
    durationSec: dur,
    startedAt: raw.startedAt,
  };
  if (raw.running === true) {
    if (!Number.isFinite(raw.endTime)) return null;
    return { ...base, running: true, remainingSec: dur, endTime: raw.endTime };
  }
  if (!Number.isFinite(raw.remainingSec) || raw.remainingSec <= 0 || raw.remainingSec > dur) return null;
  return { ...base, running: false, remainingSec: Math.ceil(raw.remainingSec), endTime: null };
}
