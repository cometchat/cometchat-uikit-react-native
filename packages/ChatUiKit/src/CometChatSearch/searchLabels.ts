import { getCometChatTranslation, getCurrentLanguage } from "../shared/resources/CometChatLocalizeNew/LocalizationManager";
import { LocalizedDateHelper, localizedDateHelperInstance } from "../shared/helper/LocalizedDateHelper";
import { pluralCountLabel } from "../shared/helper/pluralRules";

const t = getCometChatTranslation();

// ENG-57308: labels the search results list builds from a media message, in the kit language.
const COUNT_KEY: Record<string, string> = {
  image: "SEARCH_IMAGE_COUNT",
  video: "SEARCH_VIDEO_COUNT",
  audio: "SEARCH_AUDIO_COUNT",
};

/** "4 Images" / "٤ صور" / "12 Files"; any type other than image, video or audio counts as files. */
export function mediaCountLabel(type: string, count: number): string {
  return pluralCountLabel(t, COUNT_KEY[type] ?? "SEARCH_FILE_COUNT", count);
}

/** Month header over photo / video results: "November 2026" / "نوفمبر ٢٠٢٦". sentAt is in seconds. */
export function monthHeaderLabel(timestamp: number): string {
  return localizedDateHelperInstance.getFormattedDate(
    timestamp * 1000,
    LocalizedDateHelper.patterns.monthYear,
    getCurrentLanguage()
  );
}
