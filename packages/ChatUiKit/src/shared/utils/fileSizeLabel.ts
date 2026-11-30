import { getCometChatTranslation } from "../resources/CometChatLocalizeNew/LocalizationManager";
import { localizeDigits } from "../helper/LocalizedDateHelper";

const t = getCometChatTranslation();

/**
 * A file size with its unit in the kit language ("1.5 MB" in English, "١.٥ ميغابايت" in Arabic).
 * `size` is already rounded by the caller; only the unit and the digits change here (the decimal
 * point stays ".").
 */
export function fileSizeLabel(
  key: "FILE_SIZE_BYTES" | "FILE_SIZE_KB" | "FILE_SIZE_MB",
  size: string | number
): string {
  return localizeDigits(t(key).replace("{size}", String(size)));
}
