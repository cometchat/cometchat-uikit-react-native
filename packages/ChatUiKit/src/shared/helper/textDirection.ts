import { COLOR_CLOSE_TAG, COLOR_OPEN_TAG, HEX_COLOR_REGEX } from "../formatters/richTextWireFormat";

// ENG-41314: direction of a piece of user text, by its first strong character (what HTML's
// dir="auto" does). Used so a message aligns by its own language, not the chat's direction.

// Hebrew, Arabic, Syriac, Thaana, NKo, Samaritan, Mandaic, Arabic Extended, and the
// Hebrew/Arabic presentation forms.
// Arabic-Indic digits (U+0660-0669, U+06F0-06F9) and U+FEFF are bidi-weak, not strong RTL: left out.
const RTL_CHAR = /[\u0590-\u065F\u066A-\u06EF\u06FA-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE]/;
// Any letter in another script counts as a strong left-to-right character.
const STRONG_CHAR = /\p{L}/u;
// hasVisibleDigit: a 0-9 the reader sees. A keycap emoji ("1️⃣", "#️⃣") is an emoji, not a digit.
const KEYCAP = /[0-9#*]\uFE0F?\u20E3/g;
const DIGIT = /[0-9]/;

// ENG-41314 part 2: wrap a name, file name or number before dropping it into a translated
// sentence, so it keeps its own direction and can't reorder the words around it
// (FSI U+2068 … PDI U+2069, invisible).
const FSI = "\u2068";
const PDI = "\u2069";
// Bidi controls a display name must not carry into a sentence: an embedded PDI would close our
// isolate early, an override (RLO U+202E) would reverse the words after it — a spoofing vector.
const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/**
 * ENG-41456: a display name drawn on its own (list titles, headers, sender names) must not carry
 * bidi controls either — an override (RLO) reverses the text after it, so "Eve" + RLO + "evil"
 * renders as "Evelive" ("Trojan Source"). Strips them; no isolates added (LRI/FSI around a
 * standalone iOS title truncated it before, see pinLtr).
 */
export function stripBidiControls(text?: string | null): string {
  return (text || "").replace(BIDI_CONTROLS, "");
}

export function isolateText(text: string): string {
  const clean = stripBidiControls(text);
  return clean ? FSI + clean + PDI : "";
}

// ENG-41314: URLs, emails and code are left-to-right whatever the message language. Inside an
// Arabic message the bidi algorithm otherwise moves their edge punctuation: "/https://x.com/docs"
// and ";()x = foo" (seen on iOS and Android). A left-to-right mark (LRM U+200E) on each side
// pins the edges. Not LRI…PDI: in a forced-RTL iOS bubble that truncated the text to one line
// ("user…"), seen on device and gone with the isolates removed (A/B).
export const LRM = "\u200E";
export function pinLtr(text: string): string {
  if (!text || (text.startsWith(LRM) && text.endsWith(LRM))) return text;
  return LRM + text + LRM;
}

// ENG-41314: a sentence built from a translated template takes the template's direction, not the
// direction of an isolated name at its start. iOS let the name decide: "joined the group أحمد علي"
// in an English UI (Android skipped the isolate correctly). LRM/RLM in front sets it explicitly.
const RLM = "\u200F";
export function withSentenceDirection(sentence: string): string {
  const dir = firstStrongDirection(sentence);
  return dir === "rtl" ? RLM + sentence : dir === "ltr" ? LRM + sentence : sentence;
}

/**
 * Fills `${key}` placeholders with isolated names and gives the sentence the template's own
 * direction — the one call every name-in-a-sentence site needs (ENG-41314).
 */
export function sentenceWithNames(template: string, names: Record<string, string>): string {
  // One pass: a name that literally contains "${onName}" is never expanded again.
  const out = template.replace(/\$\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(names, key) ? isolateText(names[key]) : match
  );
  return withSentenceDirection(out);
}

// Unicode bidi P2/P3: LRM is a strong LTR character, RLM and ALM strong RTL, and anything inside
// an isolate (LRI/RLI/FSI … PDI) is skipped — so the result agrees with withSentenceDirection().
const LRI = "\u2066";
const RLI = "\u2067";
export function firstStrongDirection(text: string): "ltr" | "rtl" | null {
  let depth = 0;
  for (const ch of text) {
    if (ch === LRI || ch === RLI || ch === FSI) { depth++; continue; }
    if (ch === PDI) { if (depth > 0) depth--; continue; }
    if (depth > 0) continue;
    if (ch === LRM) return "ltr";
    if (ch === RLM || ch === "\u061C") return "rtl";
    if (RTL_CHAR.test(ch)) return "rtl";
    if (STRONG_CHAR.test(ch)) return "ltr";
  }
  return null;
}

// Wire markup the reader never sees: mention tokens (<@uid:x>, <@all:x>) and colour tags
// (<color=#hex>…</color>). Read raw, "<@uid:" made a message starting with a mention LTR.
// The colour tag comes from the wire format, so it matches exactly what the rich-text formatter draws.
// ponytail: the tags ("<color=", "</color>") hold no regex metacharacters, so they go in unescaped.
const HIDDEN_MARKUP = new RegExp(
  "<@(?:uid|all):[^>]*>|" +
    COLOR_OPEN_TAG + HEX_COLOR_REGEX.source.replace(/^\^|\$$/g, "") + ">|" +
    COLOR_CLOSE_TAG,
  "gi"
);

/** Direction of a message by its first strong character, ignoring markup the reader never sees. */
export function messageDirection(text: string): "ltr" | "rtl" | null {
  return firstStrongDirection(text.replace(HIDDEN_MARKUP, ""));
}

/** Whether the reader sees a 0-9 digit (a mention's uid, a colour tag's hex or a keycap emoji does not count). */
export function hasVisibleDigit(text: string): boolean {
  return DIGIT.test(text.replace(HIDDEN_MARKUP, "").replace(KEYCAP, ""));
}

/**
 * ENG-41385: style that aligns a piece of user text (a link preview's title or description) by
 * its own language. `direction` on the Text node makes `textAlign: "left"` its own start edge:
 * React Native resolves "left" against the node's Yoga direction. Nothing for text without letters.
 */
export function ownLanguageTextStyle(text?: string | null) {
  const dir = messageDirection(text ?? "");
  return dir ? ({ direction: dir, writingDirection: dir, textAlign: "left" } as const) : undefined;
}
