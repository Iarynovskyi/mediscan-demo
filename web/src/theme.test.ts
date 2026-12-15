import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SELECTION, STEEL, theme } from './theme';

const lum = (hex: string) => {
  const [r, g, b] = (hex.match(/\w\w/g) ?? []).map((x) => {
    const v = parseInt(x, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'styles.css'), 'utf8');
const vars = (selector: string) => {
  const block = css.slice(css.indexOf(selector)).split('}')[0];
  return Object.fromEntries(
    [...block.matchAll(/(--ms-[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]),
  );
};

describe('палітра steel', () => {
  it('10 відтінків від світлого до темного, задані кольори на своїх місцях', () => {
    const steel = theme.colors!.steel!;
    expect(steel).toHaveLength(10);
    expect([steel[3], steel[5], steel[6], steel[7], steel[9]]).toEqual([
      STEEL.link,
      STEEL.hover,
      STEEL.filled,
      STEEL.deep,
      STEEL.selectedBg,
    ]);
    for (let i = 1; i < 10; i++) expect(lum(steel[i])).toBeLessThan(lum(steel[i - 1]));
    expect(theme.primaryColor).toBe('steel');
    expect(steel[(theme.primaryShade as { dark: number }).dark]).toBe(STEEL.filled);
    expect(steel[(theme.primaryShade as { light: number }).light]).toBe(STEEL.filled);
  });

  it('текст на кнопках і посиланнях: контраст ≥ 4.5 в обох темах', () => {
    expect(contrast(STEEL.onFilled, STEEL.filled)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(STEEL.onFilled, STEEL.hover)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(STEEL.selectedText, STEEL.selectedBg)).toBeGreaterThanOrEqual(4.5);
    for (const v of [vars(':root'), vars("[data-mantine-color-scheme='light']")]) {
      for (const bg of [v['--ms-bg'], v['--ms-surface'], v['--ms-surface-active']]) {
        expect(contrast(v['--ms-link'], bg)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(v['--ms-nav-active-fg'], v['--ms-surface-active'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--ms-new-fg'], v['--ms-new-bg'])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('filled-кнопка: #4c6d89, білий текст, hover світліший і теж ≥ 4.5', () => {
    expect(STEEL.filled).toBe('#4c6d89');
    expect(STEEL.onFilled).toBe('#ffffff');
    expect(lum(STEEL.hover)).toBeGreaterThan(lum(STEEL.filled));
    expect(contrast(STEEL.onFilled, STEEL.hover)).toBeGreaterThanOrEqual(4.5);
  });

  it('обраний стан: заливка, білий текст ≥ 4.5, проти фону необраного ≥ 3 в обох темах', () => {
    const themes = [
      [SELECTION.dark, vars(':root')],
      [SELECTION.light, vars("[data-mantine-color-scheme='light']")],
      [SELECTION.dark, vars('.ms-study-viewer {')],
    ] as const;
    expect(SELECTION.dark.bg).toBe('#4c6d89');
    expect(SELECTION.light.bg).toBe('#3d5a73');
    expect(SELECTION.dark.border).toBe('#3a4250');
    for (const [sel, v] of themes) {
      expect(v['--ms-sel-bg']).toBe(sel.bg);
      expect(v['--ms-sel-fg']).toBe('#ffffff');
      expect(contrast(v['--ms-sel-fg'], v['--ms-sel-bg'])).toBeGreaterThanOrEqual(4.5);
      for (const bg of [v['--ms-bg'], v['--ms-surface'], v['--ms-sidebar']].filter(Boolean)) {
        expect(contrast(v['--ms-sel-bg'], bg)).toBeGreaterThanOrEqual(3);
        expect(contrast(v['--ms-unsel-fg'], bg)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(v['--ms-text'], v['--ms-unsel-hover'])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('елементи вибору стилізовані централізовано: класи теми, без інлайн-кольорів за станом', () => {
    const c = theme.components as Record<string, { classNames?: unknown }>;
    expect(c.SegmentedControl.classNames).toMatchObject({
      indicator: 'ms-seg-indicator',
      label: 'ms-seg-label',
    });
    expect(c.Chip.classNames).toMatchObject({ label: 'ms-chip' });
    expect(c.Tabs.classNames).toMatchObject({ tab: 'ms-tab' });
    expect(c.Radio.classNames).toMatchObject({ radio: 'ms-radio' });
    expect(c.Button.classNames).toMatchObject({ root: 'ms-btn' });
    for (const sel of [
      ".ms-toggle[aria-pressed='true']",
      ".ms-toggle[aria-selected='true']",
      '.ms-toggle:focus-visible',
      '.ms-seg-label[data-active]',
      '.ms-seg-input:focus-visible + .ms-seg-label',
      '.ms-chip[data-checked]',
      '.ms-tab[data-active]',
    ]) {
      expect(css).toContain(sel);
    }
    const src = import.meta.glob('./**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<
      string,
      string
    >;
    const offenders = Object.entries(src)
      .filter(([p]) => !p.includes('.test.'))
      .filter(([, code]) =>
        /(on|opacity === o|preset === p|showCompare|view\.invert)\s*\?\s*'var\(--ms-(text|surface-active)\)'/.test(
          code,
        ),
      )
      .map(([p]) => p);
    expect(offenders).toEqual([]);
  });

  it('у стилях не лишилось стандартних синіх', () => {
    expect(css).not.toMatch(/#(5b9dff|8ab8ff|2f6fd6|1f58b8|b5d2ff|1d4f99|dfe8f5|1b2a42)/i);
  });
});

const chroma = (hex: string) => {
  const c = (hex.match(/\w\w/g) ?? []).map((x) => parseInt(x, 16));
  return (Math.max(...c) - Math.min(...c)) / 255;
};

describe('без неону: пласкі приглушені кольори', () => {
  const tones = ['high', 'mid', 'low', 'unrel'];
  const themes = { dark: vars(':root'), light: vars("[data-mantine-color-scheme='light']") };

  it('жодних тіней і світінь у стилях і компонентах', () => {
    expect(css).not.toMatch(/text-shadow|drop-shadow|0 0 \d+px [^;]*(#|rgb)/);
    const shadows = [...css.matchAll(/box-shadow:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(shadows.every((s) => s === 'none')).toBe(true);
  });

  it.each(Object.entries(themes))('%s: семантичні тони з контрастом ≥ 4.5 і без кислотності', (name, v) => {
    for (const t of tones) {
      expect(contrast(v[`--ms-${t}-fg`], v[`--ms-${t}-bg`])).toBeGreaterThanOrEqual(4.5);
      expect(chroma(v[`--ms-${t}-bg`])).toBeLessThanOrEqual(0.12);
      if (name === 'dark') expect(chroma(v[`--ms-${t}-fg`])).toBeLessThanOrEqual(0.35);
    }
    for (const b of ['likely', 'possible']) expect(chroma(v[`--ms-bar-${b}`])).toBeLessThanOrEqual(0.3);
  });

  it('вибрана картка стану: тонка рамка steel і легкий фон, без тіні', () => {
    const rule = css.slice(css.indexOf('.ms-select-card[data-selected]')).split('}')[0];
    expect(rule).toContain('border-color: var(--ms-sel-bg)');
    expect(rule).toContain('background: var(--ms-surface-active)');
    expect(rule).not.toContain('shadow');
  });

  it('червоний, жовтий, помаранчевий і зелений Mantine приглушені', () => {
    for (const c of ['red', 'yellow', 'orange', 'green'] as const) {
      for (const shade of theme.colors![c]!.slice(4)) expect(chroma(shade)).toBeLessThanOrEqual(0.4);
    }
  });
});
