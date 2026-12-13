import { languagesAr, languagesEn } from "./language-labels";
import type { SearchableTagOption } from "../components/registration/SearchableTagsField";


const languageCodes = Object.keys(languagesEn).filter((code) => {
  return Boolean(languagesEn[code]);
});

export const POPULAR_LANGUAGES_INITIAL_SUGGESTIONS = [
  "English",
  "Arabic",
  "Turkish",
  "French",
  "German",
  "Spanish",
  "Russian",
  "Portuguese",
  "Chinese",
];

export const POPULAR_LANGUAGE_OPTIONS: SearchableTagOption[] = languageCodes
  .map((code) => {
    const englishName = languagesEn[code];
    const arabicName = languagesAr[code] || englishName;

    let nativeName = "";
    try {
      nativeName =
        new Intl.DisplayNames([code], { type: "language" }).of(code) || "";
    } catch {
      /* Existing translated labels remain available. */
    }
    const aliases: Record<string, string> = {
      en: "انجليزي انجليزية إنكليزي إنكليزية english",
      ar: "عربي عربية Arabic",
      tr: "تركي تركية Türkçe",
      fr: "فرنسي فرنسية Français",
      de: "الماني المانية ألماني ألمانية Deutsch",
      es: "اسباني اسبانية إسباني إسبانية Español",
      zh: "صيني صينية 普通话 中文 Mandarin",
      ku: "كردي كردية Kurdî",
      fa: "فارسي فارسية فارسی",
      ru: "روسي روسية Русский",
      uk: "اوكراني اوكرانية українська",
    };
    return {
      value: englishName,
      label: arabicName,
      searchText: `${arabicName} ${englishName} ${code} ${nativeName} ${aliases[code] || ""}`,
    };
  })
  .sort((a, b) => a.label.localeCompare(b.label, "ar"));
