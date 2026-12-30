import type { Locale } from "@/i18n";

export interface OfficialLanguageItem {
  code: string;
  nativeName: string;
  englishName: string;
  /** Mapped app dictionary locale (5 full packs; others fallback cleanly to en) */
  appLocale: Locale;
  isFullPack?: boolean;
}

/**
 * Supported full-pack languages (5 complete dictionaries)
 */
export const OFFICIAL_LANGUAGES: OfficialLanguageItem[] = [
  { code: "zh-CN", nativeName: "中文(简体)", englishName: "Simplified Chinese", appLocale: "zh-CN", isFullPack: true },
  { code: "zh-TW", nativeName: "中文(繁體)", englishName: "Traditional Chinese", appLocale: "zh-TW", isFullPack: true },
  { code: "en", nativeName: "English", englishName: "English", appLocale: "en", isFullPack: true },
  { code: "ja", nativeName: "日本語", englishName: "Japanese", appLocale: "ja", isFullPack: true },
  { code: "ko", nativeName: "한국어", englishName: "Korean", appLocale: "ko", isFullPack: true },
];

export function findOfficialLanguage(code: string | null | undefined): OfficialLanguageItem {
  if (!code) return OFFICIAL_LANGUAGES[0];
  return (
    OFFICIAL_LANGUAGES.find((l) => l.code === code) ??
    OFFICIAL_LANGUAGES.find((l) => l.appLocale === code) ??
    OFFICIAL_LANGUAGES[0]
  );
}
