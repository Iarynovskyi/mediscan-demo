import i18n from '../i18n';
import { levelNoteText, levelRuleText, riskRuleText, riskWhyText } from './rules';

const LEVEL = { likelyMin: 0.5, displayMethod: 'spec90', noFindingCapped: true };
const RISK = {
  critical: ['Pneumothorax', 'Pleural Effusion', 'Edema'],
  highProbability: 0.7,
  nonPathology: ['No Finding', 'Support Devices'],
  generalSigns: ['Lung Opacity', 'Enlarged Cardiomediastinum'],
};

describe('правила рівнів і ризику: з параметрів api, обома мовами', () => {
  it('українська', async () => {
    await i18n.changeLanguage('uk');
    expect(riskRuleText(RISK)).toBe(
      '«Першочергово»: критичний стан (пневмоторакс, плевральний випіт, набряк легень) з рівнем «ймовірно» або ' +
        'будь-яка патологія з імовірністю від 70%. Загальні ознаки (затемнення в легенях, розширення середостіння) ' +
        'самі по собі «Першочергово» за ймовірністю не дають, лише «Переглянути». ' +
        '«Можна відкласти»: бал нижче порогу сортування, жодної патології ' +
        '«ймовірно» і жодного критичного стану «можливо» / «ймовірно». «Переглянути»: решта, зокрема ненадійні знімки. ' +
        '«Без патологій» і «Медичні пристрої» патологією не вважаються.',
    );
    expect(levelRuleText(LEVEL)).toContain('Поріг показу «можливо»');
    expect(levelRuleText({ ...LEVEL, displayMethod: 'risk' })).not.toContain('Поріг показу');
  });

  it('англійська', async () => {
    await i18n.changeLanguage('en');
    expect(riskRuleText(RISK)).toContain('“No finding” and “Support devices”');
    expect(riskRuleText(RISK)).toContain('pneumothorax, pleural effusion, pulmonary edema');
    expect(riskRuleText(RISK)).toContain(
      'General signs (lung opacity, enlarged cardiomediastinum) on their own never make an image “Priority” by ' +
        'probability, only “Review”.',
    );
    expect(riskRuleText({ ...RISK, generalSigns: [] })).not.toContain('General signs');
    expect(levelRuleText(LEVEL)).toMatch(/^“Likely” means a calibrated probability of at least 50%/);
  });

  it('«Чому»: одне речення, лише стан і відсоток', async () => {
    const base = {
      criticalLikely: [],
      strong: [],
      criticalPossible: [],
      likelyNonCritical: [],
      highProbability: 0.7,
      deferrableScore: false,
    };
    const opacity = {
      ...base,
      risk: 'mid' as const,
      generalStrong: [{ name_en: 'Lung Opacity', probability: 0.73, hidden: false }],
    };
    await i18n.changeLanguage('uk');
    expect(riskWhyText(opacity, 'mid')).toBe('Затемнення в легенях 73%. Критичних станів не знайдено.');
    expect(
      riskWhyText(
        {
          ...base,
          risk: 'mid',
          criticalPossible: [{ name_en: 'Pleural Effusion', probability: 0.12, hidden: true }],
        },
        'mid',
      ),
    ).toBe('Плевральний випіт 12%.');
    expect(
      riskWhyText(
        {
          ...base,
          risk: 'high',
          criticalLikely: [{ name_en: 'Pneumothorax', probability: 0.86, hidden: false }],
          strong: [
            { name_en: 'Pneumothorax', probability: 0.86, hidden: false },
            { name_en: 'Edema', probability: 0.74, hidden: false },
          ],
        },
        'high',
      ),
    ).toBe('Пневмоторакс 86%, Набряк легень 74%.');
    expect(riskWhyText(null, 'low')).toBe('Ознак патології не знайдено.');
    expect(riskWhyText(null, 'mid')).toBeNull();
    await i18n.changeLanguage('en');
    expect(riskWhyText(opacity, 'mid')).toBe('Lung opacity 73%. No critical conditions found.');
  });

  it('«Без патологій» не вище «можливо»: з фактичних даних, множина', async () => {
    await i18n.changeLanguage('uk');
    expect(
      levelNoteText({ pathologies: [{ name_en: 'Fracture', probability: 0.21, level: 'possible' }] }),
    ).toBe('Не вище «можливо», бо знайдено можливу патологію: перелом (21%).');
    expect(
      levelNoteText({
        pathologies: [
          { name_en: 'Atelectasis', probability: 0.35, level: 'possible' },
          { name_en: 'Fracture', probability: 0.21, level: 'possible' },
        ],
      }),
    ).toBe('Не вище «можливо», бо знайдено можливі патології: ателектаз (35%), перелом (21%).');
  });
});
