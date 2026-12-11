export type LanguageRegion =
  | 'All'
  | 'South Africa'
  | 'Africa'
  | 'Europe'
  | 'Asia'
  | 'Middle East'
  | 'Americas & Oceania';

export interface WorldLanguage {
  code: string;
  englishName: string;
  nativeName: string;
  region: Exclude<LanguageRegion, 'All'>;
  rtl?: boolean;
  saOfficial?: boolean;
}

const RTL_CODES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ku']);

// All 184 ISO 639-1 living world languages + South African official languages
const RAW_WORLD_LANGUAGES: Array<[string, string, Exclude<LanguageRegion, 'All'>, boolean?]> = [
  // South African Official Languages (Pinned first)
  ['en', 'English', 'South Africa', true],
  ['xh', 'isiXhosa', 'South Africa', true],
  ['zu', 'isiZulu', 'South Africa', true],
  ['af', 'Afrikaans', 'South Africa', true],
  ['st', 'Sesotho', 'South Africa', true],
  ['tn', 'Setswana', 'South Africa', true],
  ['nso', 'Sepedi (Sesotho sa Leboa)', 'South Africa', true],
  ['ts', 'Xitsonga', 'South Africa', true],
  ['ss', 'siSwati', 'South Africa', true],
  ['ve', 'Tshivenda', 'South Africa', true],
  ['nr', 'isiNdebele', 'South Africa', true],

  // Rest of Africa
  ['sw', 'Swahili', 'Africa'],
  ['yo', 'Yoruba', 'Africa'],
  ['ig', 'Igbo', 'Africa'],
  ['ha', 'Hausa', 'Africa'],
  ['am', 'Amharic', 'Africa'],
  ['om', 'Oromo', 'Africa'],
  ['ti', 'Tigrinya', 'Africa'],
  ['so', 'Somali', 'Africa'],
  ['rw', 'Kinyarwanda', 'Africa'],
  ['rn', 'Kirundi', 'Africa'],
  ['sn', 'Shona', 'Africa'],
  ['ny', 'Chichewa', 'Africa'],
  ['lg', 'Luganda', 'Africa'],
  ['mg', 'Malagasy', 'Africa'],
  ['wo', 'Wolof', 'Africa'],
  ['ff', 'Fulah', 'Africa'],
  ['tw', 'Twi', 'Africa'],
  ['ak', 'Akan', 'Africa'],
  ['ee', 'Ewe', 'Africa'],
  ['bm', 'Bambara', 'Africa'],
  ['ln', 'Lingala', 'Africa'],
  ['kg', 'Kongo', 'Africa'],
  ['lu', 'Luba-Katanga', 'Africa'],
  ['sg', 'Sango', 'Africa'],
  ['ki', 'Kikuyu', 'Africa'],
  ['nd', 'North Ndebele', 'Africa'],
  ['ng', 'Ndonga', 'Africa'],
  ['hz', 'Herero', 'Africa'],
  ['kj', 'Kuanyama', 'Africa'],
  ['kr', 'Kanuri', 'Africa'],
  ['aa', 'Afar', 'Africa'],

  // Global Major & Europe
  ['fr', 'French', 'Europe'],
  ['es', 'Spanish', 'Europe'],
  ['pt', 'Portuguese', 'Europe'],
  ['de', 'German', 'Europe'],
  ['it', 'Italian', 'Europe'],
  ['nl', 'Dutch', 'Europe'],
  ['ru', 'Russian', 'Europe'],
  ['uk', 'Ukrainian', 'Europe'],
  ['pl', 'Polish', 'Europe'],
  ['ro', 'Romanian', 'Europe'],
  ['el', 'Greek', 'Europe'],
  ['cs', 'Czech', 'Europe'],
  ['sk', 'Slovak', 'Europe'],
  ['hu', 'Hungarian', 'Europe'],
  ['sv', 'Swedish', 'Europe'],
  ['no', 'Norwegian', 'Europe'],
  ['nb', 'Norwegian Bokmål', 'Europe'],
  ['nn', 'Norwegian Nynorsk', 'Europe'],
  ['da', 'Danish', 'Europe'],
  ['fi', 'Finnish', 'Europe'],
  ['is', 'Icelandic', 'Europe'],
  ['ga', 'Irish', 'Europe'],
  ['gd', 'Scottish Gaelic', 'Europe'],
  ['cy', 'Welsh', 'Europe'],
  ['br', 'Breton', 'Europe'],
  ['kw', 'Cornish', 'Europe'],
  ['gv', 'Manx', 'Europe'],
  ['eu', 'Basque', 'Europe'],
  ['ca', 'Catalan', 'Europe'],
  ['gl', 'Galician', 'Europe'],
  ['oc', 'Occitan', 'Europe'],
  ['co', 'Corsican', 'Europe'],
  ['sc', 'Sardinian', 'Europe'],
  ['rm', 'Romansh', 'Europe'],
  ['lb', 'Luxembourgish', 'Europe'],
  ['fy', 'Western Frisian', 'Europe'],
  ['fo', 'Faroese', 'Europe'],
  ['et', 'Estonian', 'Europe'],
  ['lv', 'Latvian', 'Europe'],
  ['lt', 'Lithuanian', 'Europe'],
  ['be', 'Belarusian', 'Europe'],
  ['bg', 'Bulgarian', 'Europe'],
  ['mk', 'Macedonian', 'Europe'],
  ['sr', 'Serbian', 'Europe'],
  ['hr', 'Croatian', 'Europe'],
  ['bs', 'Bosnian', 'Europe'],
  ['sl', 'Slovenian', 'Europe'],
  ['sq', 'Albanian', 'Europe'],
  ['mt', 'Maltese', 'Europe'],
  ['wa', 'Walloon', 'Europe'],
  ['an', 'Aragonese', 'Europe'],
  ['li', 'Limburgish', 'Europe'],
  ['se', 'Northern Sami', 'Europe'],
  ['os', 'Ossetian', 'Europe'],
  ['ab', 'Abkhazian', 'Europe'],
  ['av', 'Avaric', 'Europe'],
  ['ce', 'Chechen', 'Europe'],
  ['cv', 'Chuvash', 'Europe'],
  ['ba', 'Bashkir', 'Europe'],
  ['tt', 'Tatar', 'Europe'],
  ['kv', 'Komi', 'Europe'],
  ['yi', 'Yiddish', 'Europe'],
  ['eo', 'Esperanto', 'Europe'],
  ['ia', 'Interlingua', 'Europe'],
  ['ie', 'Interlingue', 'Europe'],
  ['io', 'Ido', 'Europe'],
  ['vo', 'Volapük', 'Europe'],
  ['la', 'Latin', 'Europe'],
  ['cu', 'Church Slavic', 'Europe'],

  // Middle East & Central Asia
  ['ar', 'Arabic', 'Middle East'],
  ['he', 'Hebrew', 'Middle East'],
  ['fa', 'Persian (Farsi)', 'Middle East'],
  ['tr', 'Turkish', 'Middle East'],
  ['ku', 'Kurdish', 'Middle East'],
  ['az', 'Azerbaijani', 'Middle East'],
  ['hy', 'Armenian', 'Middle East'],
  ['ka', 'Georgian', 'Middle East'],
  ['ps', 'Pashto', 'Middle East'],
  ['kk', 'Kazakh', 'Middle East'],
  ['uz', 'Uzbek', 'Middle East'],
  ['ky', 'Kyrgyz', 'Middle East'],
  ['tg', 'Tajik', 'Middle East'],
  ['tk', 'Turkmen', 'Middle East'],
  ['ug', 'Uyghur', 'Middle East'],

  // Asia
  ['zh', 'Chinese (Mandarin)', 'Asia'],
  ['hi', 'Hindi', 'Asia'],
  ['bn', 'Bengali', 'Asia'],
  ['ur', 'Urdu', 'Asia'],
  ['pa', 'Punjabi', 'Asia'],
  ['mr', 'Marathi', 'Asia'],
  ['te', 'Telugu', 'Asia'],
  ['ta', 'Tamil', 'Asia'],
  ['gu', 'Gujarati', 'Asia'],
  ['kn', 'Kannada', 'Asia'],
  ['ml', 'Malayalam', 'Asia'],
  ['or', 'Odia', 'Asia'],
  ['as', 'Assamese', 'Asia'],
  ['ne', 'Nepali', 'Asia'],
  ['si', 'Sinhala', 'Asia'],
  ['sd', 'Sindhi', 'Asia'],
  ['ks', 'Kashmiri', 'Asia'],
  ['sa', 'Sanskrit', 'Asia'],
  ['bh', 'Bihari', 'Asia'],
  ['pi', 'Pali', 'Asia'],
  ['dv', 'Divehi', 'Asia'],
  ['ja', 'Japanese', 'Asia'],
  ['ko', 'Korean', 'Asia'],
  ['vi', 'Vietnamese', 'Asia'],
  ['th', 'Thai', 'Asia'],
  ['lo', 'Lao', 'Asia'],
  ['km', 'Khmer', 'Asia'],
  ['my', 'Burmese', 'Asia'],
  ['id', 'Indonesian', 'Asia'],
  ['ms', 'Malay', 'Asia'],
  ['tl', 'Tagalog (Filipino)', 'Asia'],
  ['jv', 'Javanese', 'Asia'],
  ['su', 'Sundanese', 'Asia'],
  ['mn', 'Mongolian', 'Asia'],
  ['bo', 'Tibetan', 'Asia'],
  ['dz', 'Dzongkha', 'Asia'],
  ['ii', 'Sichuan Yi', 'Asia'],
  ['za', 'Zhuang', 'Asia'],

  // Americas & Oceania
  ['qu', 'Quechua', 'Americas & Oceania'],
  ['gn', 'Guarani', 'Americas & Oceania'],
  ['ay', 'Aymara', 'Americas & Oceania'],
  ['ht', 'Haitian Creole', 'Americas & Oceania'],
  ['nv', 'Navajo', 'Americas & Oceania'],
  ['oj', 'Ojibwa', 'Americas & Oceania'],
  ['cr', 'Cree', 'Americas & Oceania'],
  ['iu', 'Inuktitut', 'Americas & Oceania'],
  ['ik', 'Inupiaq', 'Americas & Oceania'],
  ['kl', 'Kalaallisut (Greenlandic)', 'Americas & Oceania'],
  ['mi', 'Māori', 'Americas & Oceania'],
  ['sm', 'Samoan', 'Americas & Oceania'],
  ['to', 'Tongan', 'Americas & Oceania'],
  ['ty', 'Tahitian', 'Americas & Oceania'],
  ['fj', 'Fijian', 'Americas & Oceania'],
  ['bi', 'Bislama', 'Americas & Oceania'],
  ['ho', 'Hiri Motu', 'Americas & Oceania'],
  ['ch', 'Chamorro', 'Americas & Oceania'],
  ['mh', 'Marshallese', 'Americas & Oceania'],
  ['na', 'Nauru', 'Americas & Oceania'],
];

const NATIVE_OVERRIDES: Record<string, string> = {
  en: 'English',
  xh: 'isiXhosa',
  zu: 'isiZulu',
  af: 'Afrikaans',
  st: 'Sesotho',
  tn: 'Setswana',
  nso: 'Sepedi',
  ts: 'Xitsonga',
  ss: 'siSwati',
  ve: 'Tshivenda',
  nr: 'isiNdebele',
  sw: 'Kiswahili',
  yo: 'Èdè Yorùbá',
  ig: 'Asụsụ Igbo',
  ha: 'Hausa',
  am: 'አማርኛ',
  so: 'Soomaali',
  sn: 'chiShona',
  fr: 'Français',
  es: 'Español',
  pt: 'Português',
  de: 'Deutsch',
  it: 'Italiano',
  nl: 'Nederlands',
  ru: 'Русский',
  uk: 'Українська',
  pl: 'Polski',
  el: 'Ελληνικά',
  ar: 'العربية',
  he: 'עברית',
  fa: 'فارسی',
  tr: 'Türkçe',
  zh: '中文',
  hi: 'हिन्दी',
  bn: 'বাংলা',
  ur: 'اردو',
  ta: 'தமிழ்',
  te: 'తెలుగు',
  ja: '日本語',
  ko: '한국어',
  vi: 'Tiếng Việt',
  th: 'ไทย',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
  tl: 'Tagalog',
  mi: 'Te Reo Māori',
  sm: 'Gagana Sāmoa',
};

function resolveNativeName(code: string, fallbackEnglish: string): string {
  if (NATIVE_OVERRIDES[code]) return NATIVE_OVERRIDES[code];
  try {
    const dn = new Intl.DisplayNames([code], { type: 'language' });
    const out = dn.of(code);
    if (out && out.toLowerCase() !== code.toLowerCase()) {
      return out.charAt(0).toUpperCase() + out.slice(1);
    }
  } catch {
    // fallback below
  }
  return fallbackEnglish;
}

export const WORLD_LANGUAGES: WorldLanguage[] = RAW_WORLD_LANGUAGES.map(
  ([code, englishName, region, saOfficial]) => ({
    code,
    englishName,
    nativeName: resolveNativeName(code, englishName),
    region,
    rtl: RTL_CODES.has(code),
    saOfficial: Boolean(saOfficial),
  })
);

export function getLanguageByCode(code: string): WorldLanguage {
  const found = WORLD_LANGUAGES.find((l) => l.code.toLowerCase() === code.toLowerCase());
  if (found) return found;
  let english = code.toUpperCase();
  let native = code.toUpperCase();
  try {
    const dnEn = new Intl.DisplayNames(['en'], { type: 'language' });
    const dnNative = new Intl.DisplayNames([code], { type: 'language' });
    english = dnEn.of(code) || english;
    native = dnNative.of(code) || english;
  } catch {
    // custom tag
  }
  return {
    code,
    englishName: english,
    nativeName: native,
    region: 'Americas & Oceania',
    rtl: RTL_CODES.has(code.split('-')[0]),
  };
}
