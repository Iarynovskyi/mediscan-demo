export const LANGS = ['en', 'uk'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'en';

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (LANGS as readonly string[]).includes(v);
}

const en = {
  'class.Atelectasis': 'Atelectasis',
  'class.Cardiomegaly': 'Cardiomegaly',
  'class.Consolidation': 'Consolidation',
  'class.Edema': 'Pulmonary edema',
  'class.Enlarged Cardiomediastinum': 'Enlarged cardiomediastinum',
  'class.Fracture': 'Fracture',
  'class.Lung Lesion': 'Lung lesion',
  'class.Lung Opacity': 'Lung opacity',
  'class.No Finding': 'No finding',
  'class.Pleural Effusion': 'Pleural effusion',
  'class.Pleural Other': 'Other pleural abnormality',
  'class.Pneumonia': 'Pneumonia',
  'class.Pneumothorax': 'Pneumothorax',
  'class.Support Devices': 'Support devices',

  'level.likely': 'likely',
  'level.possible': 'possible',
  'level.unlikely': 'unlikely',
  'risk.high': 'Priority',
  'risk.mid': 'Review',
  'risk.low': 'Can wait',
  'verdict.agree': 'agree',
  'verdict.disagree': 'disagree',
  'source.seed': 'demo set (NIH ChestX-ray14)',
  'source.manual': 'manual upload',
  'view.PA': 'PA (posteroanterior)',
  'view.AP': 'AP (anteroposterior)',
  'view.LL': 'lateral',
  'view.LATERAL': 'lateral',
  'view.frontal_auto': 'frontal (auto)',
  'view.unknown': 'view not determined',
  'relative.times': '{{x}}× more often than usual',
  'relative.max': '10×+ more often than usual',

  'warning.low_resolution':
    'Low image resolution ({{h}}×{{w}} px): small details (fractures, nodules) may be lost.',
  'warning.too_small': 'Image too small ({{h}}×{{w}} px) for analysis: result is unreliable.',
  'warning.too_dark': 'Image too dark (mean brightness {{mean}}/255).',
  'warning.too_bright': 'Image too bright / overexposed (mean brightness {{mean}}/255).',
  'warning.low_contrast': 'Very low contrast (std {{std}}): possibly a photo of a screen or faded film.',
  'warning.blurry': 'Image is strongly blurred (Laplacian variance {{lap}}).',
  'warning.colored':
    'Colour image: an X-ray should be greyscale. Possibly a photo of a screen or not an X-ray.',
  'warning.not_xray_color': 'Brightly coloured image. This does not look like an X-ray.',
  'warning.not_xray': 'This does not look like an X-ray (a photo, document or another image), retake.',
  'warning.maybe_not_xray': 'Check that this is an X-ray: the image may not be a chest X-ray.',
  'warning.not_frontal':
    'This does not look like a frontal (PA/AP) chest X-ray (lateral view or another image).',
  'warning.unusual_image': 'The image differs substantially from typical chest X-rays.',
  'warning.uniform': 'The image is uniform (brightness range {{range}} of 255): there is no X-ray on it.',
  'warning.no_structure':
    'No anatomical structure in the image (noise or a smooth gradient): this is not an X-ray.',

  'rule.level':
    '“Likely” means a calibrated probability of at least {{likely}}. “Possible” is above the threshold for the condition but below {{likely}}. Everything else is “unlikely”.',
  'rule.levelDisplay':
    'The display threshold for “possible” is the stricter of the sorting threshold and the 90% specificity threshold. Critical conditions are always shown at the sorting threshold.',
  'rule.noFindingCap':
    '“No finding” is never above “possible” if at least one pathology is above its threshold.',
  'rule.percent': 'Percentages are calibrated probabilities.',

  'audit.login': 'sign-in',
  'audit.login_failed': 'failed sign-in',
  'audit.login_rate_limited': 'sign-in blocked by IP',
  'audit.logout': 'sign-out',
  'audit.session_expired': 'session ended (timeout)',
  'audit.password_changed': 'password changed',
  'audit.password_reset': 'password reset',
  'audit.user_created': 'user created',
  'audit.user_disabled': 'user disabled',
  'audit.user_enabled': 'user enabled',
  'audit.user_roles_changed': 'roles changed',
  'audit.study_opened': 'study opened',
  'audit.study_taken_over': 'study taken over',
  'audit.review_saved': 'draft saved',
  'audit.review_confirmed': 'conclusion confirmed',
  'audit.review_unconfirmed': 'confirmation revoked',
  'audit.pdf_exported': 'PDF export',
  'audit.study_uploaded': 'images uploaded',
  'audit.study_reanalyzed': 're-analysis',
  'audit.upload_rate_limited': 'upload limit reached',
  'audit.study_expired': 'study removed after the demo retention period',
  'audit.settings_changed': 'settings changed',
  'audit.stats_exported': 'statistics export',
  'audit.audit_exported': 'audit log export',
  'audit.locale_changed': 'language changed',
  'audit.handoff_created': 'phone QR code created',
  'audit.phone_connected': 'phone connected',
  'audit.phone_disconnected': 'phone disconnected',
  'audit.phone_photo_sent': 'photo sent from phone',

  'sr.triage': 'score {{score}}, threshold {{threshold}}',
  'sr.triageTarget': ', target sensitivity {{target}}',

  'pdf.disclaimer': 'Not a medical device.',
  'pdf.title': 'MediScan · chest X-ray report',
  'pdf.docTitle': 'MediScan: study {{number}}',
  'pdf.subject': 'Chest X-ray report',
  'pdf.generated': 'Report of {{date}}',
  'pdf.patient': 'Patient',
  'pdf.study': 'Study',
  'pdf.studyDate': 'Image date',
  'pdf.view': 'View',
  'pdf.source': 'Source',
  'pdf.received': 'Received',
  'pdf.risk': 'Sorting risk',
  'pdf.riskScore': 'score {{score}}, “can wait” threshold {{threshold}}',
  'pdf.riskSensitivity': ' (sensitivity {{pct}})',
  'pdf.riskUnreliable': 'unreliable image, not assessed',
  'pdf.riskNone': 'none (analysis failed, manual review needed)',
  'pdf.image': 'Image',
  'pdf.heatmap': 'Heatmap: {{name}}, {{pct}}',
  'pdf.heatmapUnavailable': 'Heatmap unavailable.',
  'pdf.heatmapNone': 'No findings at the “possible” or “likely” level, no heatmap added.',
  'pdf.modelReport': 'Automatic report (draft)',
  'pdf.modelContradicts': 'contradicts the classification',
  'pdf.states': 'Conditions: system and physician',
  'pdf.colState': 'Condition',
  'pdf.colLevel': 'Level',
  'pdf.colProb': 'Prob.',
  'pdf.colDoctor': 'Physician',
  'pdf.colComment': 'Comment',
  'pdf.noResults': 'No analysis results (analysis failed).',
  'pdf.conclusion': 'Physician’s conclusion',
  'pdf.confirmed': 'Confirmed by: {{login}} · {{date}}',
  'pdf.footerPage': 'page {{page}} of {{pages}}',
  'pdf.footerId': 'Report ID: {{id}}',
  'pdf.systemTitle': 'MediScan · system result (chest X-ray)',
  'pdf.systemDocTitle': 'MediScan: study {{number}}, system result',
  'pdf.systemSubject': 'Chest X-ray: system result, not confirmed by a physician',
  'pdf.systemBanner': 'SYSTEM RESULT, NOT CONFIRMED BY A PHYSICIAN',
  'pdf.systemWatermark': 'System result, not confirmed by a physician',
  'pdf.systemRisk': 'Sorting category (system)',
  'pdf.systemStates': 'Conditions: system assessment',
  'pdf.systemDraft': 'Draft description',
  'pdf.filename': 'MediScan_{{number}}_{{date}}.pdf',
} as const;

export type Dict = Record<keyof typeof en, string>;
export type MessageKey = keyof typeof en;

const uk: Dict = {
  'class.Atelectasis': 'Ателектаз',
  'class.Cardiomegaly': 'Кардіомегалія',
  'class.Consolidation': 'Консолідація',
  'class.Edema': 'Набряк легень',
  'class.Enlarged Cardiomediastinum': 'Розширення середостіння',
  'class.Fracture': 'Перелом',
  'class.Lung Lesion': 'Ураження легень',
  'class.Lung Opacity': 'Затемнення в легенях',
  'class.No Finding': 'Без патологій',
  'class.Pleural Effusion': 'Плевральний випіт',
  'class.Pleural Other': 'Інші плевральні патології',
  'class.Pneumonia': 'Пневмонія',
  'class.Pneumothorax': 'Пневмоторакс',
  'class.Support Devices': 'Медичні пристрої',

  'level.likely': 'ймовірно',
  'level.possible': 'можливо',
  'level.unlikely': 'малоймовірно',
  'risk.high': 'Першочергово',
  'risk.mid': 'Переглянути',
  'risk.low': 'Можна відкласти',
  'verdict.agree': 'згоден',
  'verdict.disagree': 'не згоден',
  'source.seed': 'демо-набір (NIH ChestX-ray14)',
  'source.manual': 'вручну',
  'view.PA': 'PA (задньо-передня)',
  'view.AP': 'AP (передньо-задня)',
  'view.LL': 'бічна',
  'view.LATERAL': 'бічна',
  'view.frontal_auto': 'фронтальна (авто)',
  'view.unknown': 'проєкція не визначена',
  'relative.times': 'у {{x}}× частіше, ніж зазвичай',
  'relative.max': 'у 10×+ частіше, ніж зазвичай',

  'warning.low_resolution':
    'Низька роздільність знімка ({{h}}×{{w}} px): дрібні деталі (переломи, вузлики) можуть загубитися.',
  'warning.too_small': 'Зображення замале ({{h}}×{{w}} px) для аналізу: результат ненадійний.',
  'warning.too_dark': 'Знімок занадто темний (середня яскравість {{mean}}/255).',
  'warning.too_bright': 'Знімок занадто світлий / пересвічений (середня яскравість {{mean}}/255).',
  'warning.low_contrast': 'Дуже низький контраст (std {{std}}): можливо, фото з екрана або вицвіла плівка.',
  'warning.blurry': 'Знімок сильно розмитий (дисперсія лапласіана {{lap}}).',
  'warning.colored':
    'Кольорове зображення: рентген має бути відтінками сірого. Можливо, це фото екрана або не рентген.',
  'warning.not_xray_color': 'Яскраво кольорове зображення. Схоже, це не рентгенівський знімок.',
  'warning.not_xray': 'Схоже, це не рентгенограма (фото, документ або інше зображення), перезніміть.',
  'warning.maybe_not_xray':
    'Перевірте, чи це рентгенограма: зображення може не бути рентгенограмою грудної клітки.',
  'warning.not_frontal':
    'Схоже, це не фронтальна (PA/AP) рентгенограма грудної клітки (бічна проєкція або інше зображення).',
  'warning.unusual_image': 'Зображення суттєво відрізняється від типових рентгенограм.',
  'warning.uniform': 'Зображення однотонне (розмах яскравості {{range}} з 255): на ньому немає знімка.',
  'warning.no_structure':
    'На зображенні немає анатомічної структури (шум або плавний градієнт): схоже, це не рентгенограма.',

  'rule.level':
    '«Ймовірно» означає калібровану ймовірність не менше {{likely}}. «Можливо» означає вище порогу стану, але менше {{likely}}. Решта «малоймовірно».',
  'rule.levelDisplay':
    'Поріг показу «можливо» береться суворіший з двох: поріг сортування або поріг 90% специфічності. Критичні стани показуються завжди за порогом сортування.',
  'rule.noFindingCap':
    '«Без патологій» не буває вище «можливо», якщо хоча б одна патологія вище свого порогу.',
  'rule.percent': 'Відсоток означає калібровану ймовірність.',

  'audit.login': 'вхід',
  'audit.login_failed': 'невдалий вхід',
  'audit.login_rate_limited': 'блокування входу за IP',
  'audit.logout': 'вихід',
  'audit.session_expired': 'сесію завершено (тайм-аут)',
  'audit.password_changed': 'зміна пароля',
  'audit.password_reset': 'скидання пароля',
  'audit.user_created': 'створено користувача',
  'audit.user_disabled': 'вимкнено користувача',
  'audit.user_enabled': 'увімкнено користувача',
  'audit.user_roles_changed': 'змінено ролі',
  'audit.study_opened': 'відкрито дослідження',
  'audit.study_taken_over': 'взято на себе',
  'audit.review_saved': 'збережено чернетку',
  'audit.review_confirmed': 'підтверджено висновок',
  'audit.review_unconfirmed': 'скасовано підтвердження',
  'audit.pdf_exported': 'експорт PDF',
  'audit.study_uploaded': 'завантажено знімки',
  'audit.study_reanalyzed': 'повторний аналіз',
  'audit.upload_rate_limited': 'досягнуто ліміту завантажень',
  'audit.study_expired': 'дослідження видалено після строку зберігання демо',
  'audit.settings_changed': 'змінено налаштування',
  'audit.stats_exported': 'експорт статистики',
  'audit.audit_exported': 'експорт журналу',
  'audit.locale_changed': 'змінено мову',
  'audit.handoff_created': 'створено QR для телефона',
  'audit.phone_connected': 'телефон підключено',
  'audit.phone_disconnected': 'телефон відключено',
  'audit.phone_photo_sent': 'фото надіслано з телефона',

  'sr.triage': 'бал {{score}}, поріг {{threshold}}',
  'sr.triageTarget': ', ціль чутливості {{target}}',

  'pdf.disclaimer': 'Не є медичним виробом.',
  'pdf.title': 'MediScan · висновок рентгенограми грудної клітки',
  'pdf.docTitle': 'MediScan: дослідження {{number}}',
  'pdf.subject': 'Висновок рентгенограми грудної клітки',
  'pdf.generated': 'Звіт від {{date}}',
  'pdf.patient': 'Пацієнт',
  'pdf.study': 'Дослідження',
  'pdf.studyDate': 'Дата знімка',
  'pdf.view': 'Проєкція',
  'pdf.source': 'Джерело',
  'pdf.received': 'Надійшло',
  'pdf.risk': 'Ризик сортування',
  'pdf.riskScore': 'бал {{score}}, поріг «можна відкласти» {{threshold}}',
  'pdf.riskSensitivity': ' (чутливість {{pct}})',
  'pdf.riskUnreliable': 'ненадійний знімок, не оцінювався',
  'pdf.riskNone': 'немає (аналіз не вдався, потрібен ручний перегляд)',
  'pdf.image': 'Знімок',
  'pdf.heatmap': 'Теплова карта: {{name}}, {{pct}}',
  'pdf.heatmapUnavailable': 'Теплова карта недоступна.',
  'pdf.heatmapNone': 'Знахідок з рівнем «можливо» або «ймовірно» немає, теплова карта не додана.',
  'pdf.modelReport': 'Автоматичний опис (чернетка)',
  'pdf.modelContradicts': 'суперечить класифікації',
  'pdf.states': 'Стани: оцінка системи і лікаря',
  'pdf.colState': 'Стан',
  'pdf.colLevel': 'Рівень',
  'pdf.colProb': 'Ймовірн.',
  'pdf.colDoctor': 'Лікар',
  'pdf.colComment': 'Коментар',
  'pdf.noResults': 'Результатів аналізу немає (аналіз не вдався).',
  'pdf.conclusion': 'Висновок лікаря',
  'pdf.confirmed': 'Підтвердив: {{login}} · {{date}}',
  'pdf.footerPage': 'сторінка {{page}} з {{pages}}',
  'pdf.footerId': 'ID звіту: {{id}}',
  'pdf.systemTitle': 'MediScan · результат системи (рентгенограма грудної клітки)',
  'pdf.systemDocTitle': 'MediScan: дослідження {{number}}, результат системи',
  'pdf.systemSubject': 'Рентгенограма грудної клітки: результат системи, не підтверджено лікарем',
  'pdf.systemBanner': 'РЕЗУЛЬТАТ СИСТЕМИ, НЕ ПІДТВЕРДЖЕНО ЛІКАРЕМ',
  'pdf.systemWatermark': 'Результат системи, не підтверджено лікарем',
  'pdf.systemRisk': 'Категорія сортування (система)',
  'pdf.systemStates': 'Стани: оцінка системи',
  'pdf.systemDraft': 'Чернетка опису',
  'pdf.filename': 'MediScan_{{number}}_{{date}}.pdf',
};

export const MESSAGES: Record<Lang, Dict> = { en, uk };

export function t(lang: Lang, key: MessageKey, params: Record<string, string | number> = {}): string {
  const tpl = MESSAGES[lang][key] ?? MESSAGES.en[key] ?? key;
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => (k in params ? String(params[k]) : ''));
}

export function className(lang: Lang, nameEn: string): string {
  const key = `class.${nameEn}` as MessageKey;
  return key in MESSAGES[lang] ? MESSAGES[lang][key] : nameEn;
}

export function classNameLower(lang: Lang, nameEn: string): string {
  const n = className(lang, nameEn);
  return n.charAt(0).toLocaleLowerCase(lang === 'uk' ? 'uk-UA' : 'en-GB') + n.slice(1);
}

export const INTL_LOCALE: Record<Lang, string> = { en: 'en-GB', uk: 'uk-UA' };

export function percent(lang: Lang, v: number, digits = 0): string {
  return new Intl.NumberFormat(INTL_LOCALE[lang], { style: 'percent', maximumFractionDigits: digits }).format(
    v,
  );
}

export function viewText(lang: Lang, code: string): string {
  const key = `view.${code}` as MessageKey;
  return key in MESSAGES[lang] ? MESSAGES[lang][key] : code;
}
