import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { patientCodeLabel } from '../common/format';
import { MESSAGES } from './messages';

const locales = join(__dirname, '..', '..', '..', 'web', 'src', 'locales');
const common = (lang: 'en' | 'uk') =>
  JSON.parse(readFileSync(join(locales, lang, 'common.json'), 'utf8')) as Record<
    string,
    Record<string, string>
  >;

describe('словники api і web', () => {
  (existsSync(locales) ? it : it.skip).each(['en', 'uk'] as const)(
    '%s: стани, рівні, ризик, правила: однакові',
    (lang) => {
      const web = common(lang);
      const server = MESSAGES[lang] as Record<string, string>;
      for (const group of ['class', 'level'] as const) {
        for (const [k, v] of Object.entries(web[group])) {
          if (`${group}.${k}` in server)
            expect([`${group}.${k}`, server[`${group}.${k}`]]).toEqual([`${group}.${k}`, v]);
        }
      }
      for (const k of Object.keys(server).filter((x) => x.startsWith('class.'))) {
        expect(web.class[k.slice('class.'.length)]).toBe(server[k]);
      }
      for (const k of ['high', 'mid', 'low']) expect(server[`risk.${k}`]).toBe(web.risk[k]);
      expect(server['rule.levelDisplay']).toBe(web.rules.levelDisplay);
      expect(server['rule.level']).toBe(web.rules.level);
      expect(server['rule.noFindingCap']).toBe(web.rules.noFindingCap);
    },
  );

  it('PDF: один короткий рядок-застереження', () => {
    expect(MESSAGES.uk['pdf.disclaimer']).toBe('Не є медичним виробом.');
    expect(MESSAGES.en['pdf.disclaimer']).toBe('Not a medical device.');
  });

  it('тексти без довгого тире й крапки з комою, без назви моделі', () => {
    for (const dict of Object.values(MESSAGES))
      for (const [k, v] of Object.entries(dict)) {
        expect([k, v]).not.toEqual([k, expect.stringMatching(/[—–;]/)]);
        expect([k, v]).not.toEqual([k, expect.stringMatching(/run_\d|convnext|\{\{model\}\}/i)]);
      }
  });

  it('ключі en і uk однакові', () => {
    expect(Object.keys(MESSAGES.uk).sort()).toEqual(Object.keys(MESSAGES.en).sort());
  });
});

describe('код пацієнта для показу', () => {
  it('англійською: P-, українською, П-', () => {
    expect(patientCodeLabel('П-0023', 'en')).toBe('P-0023');
    expect(patientCodeLabel('П-0023', 'uk')).toBe('П-0023');
  });
});
