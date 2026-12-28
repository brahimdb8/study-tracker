// ربط حالات النواة (core) بألوان العرض ونصوصه
export const STATUS_CLASS = {
  completed: 'bg-success',
  compensated: 'bg-compensated',
  failed: 'bg-danger',
  frozen: 'bg-frozen',
  excused: 'bg-excused',
  rest: 'bg-rest',
  default: 'bg-default',
  future: 'bg-future',
};

export const STATUS_LABEL = {
  completed: 'مكتمل',
  compensated: 'معوّض',
  failed: 'غير مكتمل',
  frozen: 'مجمّد (حماية للسلسلة)',
  excused: 'يوم استثنائي',
  rest: 'يوم راحة (هدفه صفر)',
  default: 'بدون حكم',
  future: 'مستقبل',
};

// رمز نصي لكل حالة: المعنى لا يعتمد على اللون وحده (المصدر الوحيد لكل الصفحات)
export const STATUS_SYMBOL = {
  completed: '✓',
  compensated: '≈',
  failed: '✕',
  frozen: '❄',
  excused: '☾',
  rest: '–',
  default: '',
  future: '',
};

// تسميات قصيرة لدليل الألوان
export const STATUS_SHORT = {
  completed: 'مكتمل',
  compensated: 'معوّض',
  failed: 'غير مكتمل',
  frozen: 'مجمّد',
  excused: 'استثنائي',
  rest: 'راحة',
  default: 'بدون حكم',
  future: 'مستقبل',
};

export const PROGRESS_CLASS = {
  1: 'bg-progress-1',
  2: 'bg-progress-2',
  3: 'bg-progress-3',
};

// يحسب صنف الخلية والرمز ونسبة التدرّج والوصف الصوتي للأيام غير المكتملة
export function calendarCellMeta(status, progress) {
  if ((status === 'failed' || status === 'default') && progress && progress.tier >= 1 && progress.tier <= 3) {
    return {
      className: PROGRESS_CLASS[progress.tier],
      symbol: '',
      pct: progress.pct,
      label: status === 'failed' ? `${STATUS_LABEL.failed} (${progress.pct}%)` : `تقدّم ${progress.pct}%`,
    };
  }
  return {
    className: STATUS_CLASS[status],
    symbol: STATUS_SYMBOL[status],
    pct: null,
    label: STATUS_LABEL[status],
  };
}

export function statusText(status) {
  const sym = STATUS_SYMBOL[status];
  return sym ? `${sym} ${STATUS_LABEL[status]}` : STATUS_LABEL[status];
}

// دليل الحالات (لون + رمز + اسم) يُبنى من المصدر نفسه، textContent فقط
export function renderStatusLegend(container) {
  const frag = document.createDocumentFragment();
  for (const status of ['completed', 'compensated', 'failed', 'frozen', 'excused', 'rest', 'default', 'future']) {
    const item = document.createElement('span');
    item.className = 'legend-item';
    const box = document.createElement('span');
    box.className = `color-box ${STATUS_CLASS[status]}`;
    box.setAttribute('aria-hidden', 'true');
    box.textContent = STATUS_SYMBOL[status];
    const label = document.createElement('span');
    label.textContent = STATUS_SHORT[status];
    item.append(box, label);
    frag.appendChild(item);

    if (status === 'compensated') {
      const partial = document.createElement('span');
      partial.className = 'legend-item';
      const swatches = document.createElement('span');
      swatches.className = 'legend-swatches';
      swatches.setAttribute('aria-hidden', 'true');
      for (const tier of [1, 2, 3]) {
        const sw = document.createElement('span');
        sw.className = `color-box-sm ${PROGRESS_CLASS[tier]}`;
        swatches.appendChild(sw);
      }
      const pLabel = document.createElement('span');
      pLabel.textContent = 'جزئي (1–99%)';
      partial.append(swatches, pLabel);
      frag.appendChild(partial);
    }
  }
  container.replaceChildren(frag);
}

export const QUALITY_OPTIONS = [
  ['none', 'بدون تقييم'],
  ['excellent', '🔥 ممتاز وعالي التركيز'],
  ['good', '🟢 جيد ومثمر'],
  ['average', '🟡 متوسط (يحتاج تحسين)'],
  ['poor', '🔴 ضعيف / مشتت'],
];

// تنبيهات التخزين التي تجمعها طبقة store (ترحيل، بيانات تالفة...)
export function flushStoreNotices(store, showToast) {
  for (const n of store.takeNotices()) showToast(n, 'info');
}

// نقطة لون المادة + اسمها (textContent فقط)
export function subjectChip(subject) {
  const chip = document.createElement('span');
  chip.className = 'subject-chip';
  const dot = document.createElement('span');
  dot.className = 'subject-dot';
  dot.style.background = subject ? subject.color : 'var(--faint)';
  const name = document.createElement('span');
  name.textContent = subject ? subject.name : 'بدون مادة';
  chip.append(dot, name);
  return chip;
}
