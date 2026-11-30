/**
 * Font size for the translated label drawn inside the search file icon (CometChatSearch).
 * The label sits on a front page ~54 units wide; 15 is the design size for "FILE". Longer words
 * (ARCHIVO, BESTAND, FASCICOLO) or wide CJK glyphs shrink so they stay inside the page.
 */
export function fileIconFontSize(label: string): number {
  // ponytail: width estimate (CJK ≈ 1em, others ≈ 0.65em bold), not a text measurement.
  const units = [...label].reduce((w, c) => w + (c.charCodeAt(0) >= 0x2e80 ? 1 : 0.65), 0);
  return Math.min(15, 46 / Math.max(units, 1));
}
