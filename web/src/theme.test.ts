import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { STEEL, theme } from './theme';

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
    expect([steel[3], steel[6], steel[7], steel[9]]).toEqual([
      STEEL.link,
      STEEL.hover,
      STEEL.filled,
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

  it('у стилях не лишилось стандартних синіх', () => {
    expect(css).not.toMatch(/#(5b9dff|8ab8ff|2f6fd6|1f58b8|b5d2ff|1d4f99|dfe8f5|1b2a42)/i);
  });
});
