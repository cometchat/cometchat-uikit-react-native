import { Language } from "../resources/CometChatLocalizeNew/type";
import { getCurrentLanguage } from "../resources/CometChatLocalizeNew/LocalizationManager";
import { localizeDigits } from "./LocalizedDateHelper";

export type PluralCategory = "zero" | "one" | "two" | "few" | "many" | "other";

/**
 * CLDR cardinal plural category of a whole count below a million in the kit language.
 * Hermes has no Intl.PluralRules, so the rules are written out for the shipped languages;
 * any other language gets one / other.
 */
export function pluralCategory(count: number, language: Language): PluralCategory {
  const n = Math.abs(Math.trunc(count));
  const n10 = n % 10;
  const n100 = n % 100;
  switch (language.split("-")[0].toLowerCase()) {
    case "ar":
      if (n === 0) return "zero";
      if (n === 1) return "one";
      if (n === 2) return "two";
      if (n100 >= 3 && n100 <= 10) return "few";
      if (n100 >= 11) return "many";
      return "other";
    case "ru":
      if (n10 === 1 && n100 !== 11) return "one";
      if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return "few";
      return "many";
    case "lt":
      if (n100 >= 11 && n100 <= 19) return "other";
      if (n10 === 1) return "one";
      if (n10 >= 2) return "few";
      return "other";
    case "fr":
    case "hi":
    case "pt":
      return n <= 1 ? "one" : "other";
    case "ja":
    case "ko":
    case "ms":
    case "zh":
      return "other";
    default:
      return n === 1 ? "one" : "other";
  }
}

/**
 * "{count} …" from the translation key `<key>_<CATEGORY>` (e.g. SEARCH_FILE_COUNT_FEW), with the
 * count in that language's digits. Every bundle has `_ONE` and `_OTHER`; a language whose rule
 * uses more categories (ar, ru, lt) also has those forms. Pass the language `t` translates into
 * (useCometChatTranslation's `language`): CometChatI18nProvider swaps `t` during render but sets
 * the global language in an effect, so the default can still be the previous language. A form the
 * bundle lacks (t returns the key) falls back to `_OTHER`, never a raw key.
 */
export function pluralCountLabel(
  t: (key: string) => string,
  key: string,
  count: number,
  language: Language = getCurrentLanguage()
): string {
  const formKey = `${key}_${pluralCategory(count, language).toUpperCase()}`;
  const form = t(formKey);
  return (form === formKey ? t(`${key}_OTHER`) : form).replace(
    /\{count\}/g,
    localizeDigits(String(count), language)
  );
}
