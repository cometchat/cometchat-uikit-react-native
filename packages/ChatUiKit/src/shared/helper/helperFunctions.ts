import React from "react";
import { DeepPartial } from "./types";
import { useCometChatTranslation } from "../resources/CometChatLocalizeNew";
import { localizedDateHelperInstance, localizeDigits } from "./LocalizedDateHelper";
import { pluralCategory } from "./pluralRules";
import dayjs from "dayjs";

// ENG-41311: kit default styles use start/end so they mirror under RTL. Yoga gives start/end
// priority over left/right, so an override written as left/right would be ignored. Margin,
// padding and border keys are always written as start/end (same result in LTR and under
// forceRTL, which already swaps left/right). Bare left/right are also used by hitSlop and
// plain data, so they move only when the target already holds start/end.
const BARE_EDGE: Record<string, string> = { left: "start", right: "end" };
const LOGICAL_EDGE: Record<string, string> = {
  marginLeft: "marginStart",
  marginRight: "marginEnd",
  paddingLeft: "paddingStart",
  paddingRight: "paddingEnd",
  borderLeftWidth: "borderStartWidth",
  borderRightWidth: "borderEndWidth",
  borderLeftColor: "borderStartColor",
  borderRightColor: "borderEndColor",
  borderTopLeftRadius: "borderTopStartRadius",
  borderTopRightRadius: "borderTopEndRadius",
  borderBottomLeftRadius: "borderBottomStartRadius",
  borderBottomRightRadius: "borderBottomEndRadius",
};

export function deepMerge<
  T extends Record<string, any>,
  U extends DeepPartial<T> & Record<string, any>
>(obj1: T, obj2: U, ...rest: (DeepPartial<T> & Record<string, any>)[]): T & U {
  // Helper function to determine if a value is a plain object
  function isObject(value: any): value is object {
    if (React.isValidElement(value)) return false;
    return value && typeof value === "object" && !Array.isArray(value);
  }

  // Main deep merge function
  function merge(
    target: Record<string, any>,
    source: Record<string, any>,
    replace: boolean = false
  ): Record<string, any> {
    const output = replace ? target : { ...target };

    for (const key in source) {
      if (isObject(source[key])) {
        if (isObject(target[key])) {
          output[key] = merge(target[key], source[key]);
        } else {
          output[key] = merge({}, source[key]);
        }
      } else if (source[key] !== undefined) {
        const bare = BARE_EDGE[key];
        const twin = LOGICAL_EDGE[key] ?? (bare !== undefined && bare in output ? bare : undefined);
        if (twin === undefined) output[key] = source[key];
        // An explicit start/end in the same override wins over its left/right twin.
        else if (source[twin] === undefined) output[twin] = source[key];
      }
    }

    return output;
  }

  // Start merging obj1 and obj2, then recursively merge the rest of the objects
  let result = merge(obj1, obj2) as T & U;
  for (const obj of rest) {
    merge(result, obj, true) as T & U;
  }

  return result;
}

export function deepClone<T>(obj: T, seen = new WeakMap()): T {
  if (typeof obj !== "object" || obj === null) {
    return obj;
  }

  if (seen.has(obj)) {
    return seen.get(obj);
  }

  let clone: any;
  if (Array.isArray(obj)) {
    clone = [];
    seen.set(obj, clone);
    for (const item of obj) {
      clone.push(deepClone(item, seen));
    }
  } else {
    clone = Object.create(null); // Avoid prototype issues
    seen.set(obj, clone);

    for (const key of Object.keys(obj)) {
      clone[key] = deepClone((obj as any)[key], seen);
    }
  }

  return clone as T;
}

// ENG-57310: dayjs's ar locale writes one plural for every count ("%d ساعات"), so 17 hours read
// "17 ساعات". Arabic takes the dual for 2, the plural for 3-10 and the singular from 11. These
// forms go in a kit-only copy of the locale, so dayjs's own "ar" (a host app may use it) is untouched.
const KIT_ARABIC_LOCALE = "ar-x-cometchat";
const arabicCount = (dual: string, plural: string, singular: string) => (n: number) => {
  const category = pluralCategory(n, "ar");
  return category === "two" ? dual : `${n} ${category === "few" ? plural : singular}`;
};
function arabicRelativeTimeLocale(): string {
  if (!dayjs.Ls[KIT_ARABIC_LOCALE]) {
    const ar = dayjs.Ls.ar as any;
    dayjs.locale(
      {
        ...ar,
        name: KIT_ARABIC_LOCALE,
        // No digit hooks: with a host app's preParsePostFormat plugin, relativeTime would hand
        // mm / hh the count as "٥" (NaN to pluralCategory). localizeDigits converts afterwards.
        postformat: undefined,
        preparse: undefined,
        relativeTime: {
          ...ar.relativeTime,
          mm: arabicCount("دقيقتين", "دقائق", "دقيقة"),
          hh: arabicCount("ساعتين", "ساعات", "ساعة"),
        },
      },
      undefined,
      true
    );
  }
  return KIT_ARABIC_LOCALE;
}

export function getLastSeenTime(timestamp: number | null | undefined): string {
  try {
    // Hook must be called unconditionally (Rules of Hooks)
    const { language, t } = useCometChatTranslation();

    if (timestamp === null || timestamp === undefined) {
      return t("OFFLINE");
    }

    // Convert to milliseconds if in seconds
    if (String(timestamp).length === 10) {
      timestamp *= 1000;
    }

    // Set the appropriate Day.js locale

    // Set the appropriate Day.js locale
    dayjs.locale(language);

    const now = dayjs();
    const lastSeenTime = dayjs(timestamp);
    const diffInMinutes = now.diff(lastSeenTime, "minute");
    const diffInHours = now.diff(lastSeenTime, "hour");
    const diffInDays = now.diff(lastSeenTime, "day");
    // "X minutes ago" in the kit language's digits, with the Arabic plural forms (ENG-57310).
    const fromNow = () =>
      localizeDigits(
        (language.split("-")[0].toLowerCase() === "ar"
          ? lastSeenTime.locale(arabicRelativeTimeLocale())
          : lastSeenTime
        ).fromNow(),
        language
      );

    // For very recent times (< 1 min) → "a few seconds ago"
    if (diffInMinutes < 1) {
      const relativeTimeString = fromNow();
      // Day.js will give "a few seconds ago" localized
      return `${t("LAST_SEEN")} ${relativeTimeString}`;
    }

    // For times less than 24 hours → relative ("X minutes ago", "X hours ago")
    if (diffInHours < 24) {
      const relativeTimeString = fromNow();
      return `${t("LAST_SEEN")} ${relativeTimeString}`;
    }

    // For yesterday with time
    if (diffInDays === 1) {
      const timeFormat = localizedDateHelperInstance.getFormattedDate(
        timestamp,
        "timeFormat",
        language
      );
      return `${t("LAST_SEEN")} ${t("YESTERDAY")} ${timeFormat}`;
    }

    // For dates within the past week → weekday + time
    if (diffInDays < 7) {
      const formattedDate = localizedDateHelperInstance.getFormattedDate(
        timestamp,
        "dayWeekDayDateTimeFormat",
        language
      );
      return `${t("LAST_SEEN")} ${formattedDate}`;
    }

    // Older dates → full date + time
    return `${t("LAST_SEEN")} ${localizedDateHelperInstance.getFormattedDate(
      timestamp,
      "dayDateTimeFormat",
      language
    )}`;
  } catch (e) {
    console.log(e);
    return "";
  }
}