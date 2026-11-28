// خط Tajawal المضمّن: وجود ستة ملفات woff2 فقط، وتعريفات CSS، والـpreload، والترخيص، وعدم وجود اعتماد جديد.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const fontDir = join(root, 'src', 'assets', 'fonts', 'tajawal');

const EXPECTED = {
  'tajawal-arabic-400-normal.woff2': 8932,
  'tajawal-arabic-500-normal.woff2': 8940,
  'tajawal-arabic-700-normal.woff2': 9024,
  'tajawal-latin-400-normal.woff2': 10256,
  'tajawal-latin-500-normal.woff2': 9900,
  'tajawal-latin-700-normal.woff2': 9996,
};

describe('ملفات الخط', () => {
  it('ستة woff2 فقط، بأحجامها الصحيحة وبصمة wOF2', () => {
    const files = readdirSync(fontDir).filter((f) => f.endsWith('.woff2')).sort();
    expect(files).toEqual(Object.keys(EXPECTED).sort());
    for (const [f, size] of Object.entries(EXPECTED)) {
      const p = join(fontDir, f);
      expect(existsSync(p), f).toBe(true);
      expect(statSync(p).size, f).toBe(size);
      expect(readFileSync(p).subarray(0, 4).toString('ascii'), f).toBe('wOF2');
    }
    expect(readdirSync(fontDir).filter((f) => /\.(woff|ttf|otf)$/i.test(f))).toEqual([]);
    const total = Object.values(EXPECTED).reduce((a, b) => a + b, 0);
    expect(total).toBe(57048);
  });
});

describe('تعريفات CSS', () => {
  const css = read('src/styles/fonts.css');

  it('ستة @font-face بأوزان 400/500/700 وfont-display: swap وwoff2 فقط', () => {
    expect([...css.matchAll(/@font-face\s*\{/g)]).toHaveLength(6);
    expect([...css.matchAll(/font-weight:\s*(\d+);/g)].map((m) => Number(m[1]))).toEqual([400, 400, 500, 500, 700, 700]);
    expect([...css.matchAll(/font-display:\s*swap;/g)]).toHaveLength(6);
    expect([...css.matchAll(/src:\s*url\([^)]*\.woff2[^)]*\)/g)]).toHaveLength(6);
    expect(css).not.toContain('.woff)');
    expect([...css.matchAll(/unicode-range:/g)]).toHaveLength(6);
    expect(css).not.toMatch(/U\+1F[0-9A-F]/); // الإيموجي ليست ضمن نطاقات الخط
  });

  it('العائلة تبدأ بـTajawal وتبقي system-ui وخطوط الإيموجي احتياطاً', () => {
    const line = css.match(/--font-ui:\s*([^;]+);/)?.[1] || '';
    expect(line.trim().startsWith("'Tajawal'")).toBe(true);
    expect(line).toContain('system-ui');
    expect(line).toContain("'Apple Color Emoji'");
    expect(line).toContain("'Segoe UI Emoji'");
    expect(line).toContain("'Noto Color Emoji'");
    expect(line.trim().endsWith('sans-serif')).toBe(true);
  });

  it('تُستورد في main وprint وread-only-gate، ولا يبقى system-ui كعائلة أساسية', () => {
    for (const f of ['src/styles/main.css', 'src/styles/print.css', 'src/styles/read-only-gate.css']) {
      const text = read(f);
      expect(text, f).toContain("@import './fonts.css';");
      expect(text, f).toContain('font-family: var(--font-ui)');
      expect(text, f).not.toMatch(/font-family:\s*system-ui/);
    }
    expect(read('src/styles/analytics.css')).not.toMatch(/font-weight:\s*(600|800|900);/);
    expect(read('src/styles/read-only-gate.css')).not.toContain('font-weight: 800;');
  });
});

describe('الـpreload والترخيص', () => {
  it('preload واحد للعربي 400 في الصفحات الخمس مع crossorigin', () => {
    for (const p of ['index', 'analytics', 'achievements', 'settings', 'print']) {
      const html = read(`${p}.html`);
      const preloads = [...html.matchAll(/<link rel="preload" href="([^"]+)" as="font"/g)];
      expect(preloads, p).toHaveLength(1);
      expect(preloads[0][1], p).toContain('tajawal-arabic-400-normal.woff2');
      expect(html, p).toContain('crossorigin');
      expect(html, p).not.toMatch(/as="font"[^>]*tajawal-latin/);
    }
  });

  it('نص OFL محفوظ، ولا توجد إضافة @fontsource', () => {
    const ofl = read('public/fonts/tajawal/OFL.txt');
    expect(ofl).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(ofl).toContain('Google Inc.');
    expect(statSync(join(root, 'public/fonts/tajawal/OFL.txt')).size).toBe(4314);
    const pkg = JSON.parse(read('package.json'));
    expect(JSON.stringify(pkg.dependencies || {})).not.toContain('@fontsource');
    expect(JSON.stringify(pkg.devDependencies || {})).not.toContain('@fontsource');
    expect(read('FONT_SOURCE.md')).toContain('@fontsource/tajawal@5.3.0');
  });
});
