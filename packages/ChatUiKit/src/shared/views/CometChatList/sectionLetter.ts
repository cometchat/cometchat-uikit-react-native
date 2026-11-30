// Section headers for alphabetical lists (Users, Group Members, …). The list arrives sorted by the
// server, and a header row starts wherever the key changes — so only names that the server keeps
// next to each other may share a key, or a key reopens later in the list.

// Arabic writes one letter, alif, in several forms: ا, أ (hamza above), إ (hamza below), آ
// (madda). Arabic lists group them as one letter — the design (Users List, RTL) puts إيمان under
// أ — and their code points (U+0622–U+0627) keep them together in server order.
// Not ٱ (wasla, U+0671): it sorts after ي, so folding it would reopen أ at the end of the list.
const ALIF_FORMS = /^[آأإا]$/;
const ALIF_HEADER = "أ"; // أ — the label the design uses for the group
// A missing name has no first character; empty names sort first, so they stay one group.
const NO_NAME = "#";

/** The section header a list item falls under, from the first character of its name. */
export function sectionLetter(name: string | undefined): string {
  // Whole first character: an emoji is two UTF-16 units, and half of one draws as "�".
  const first = name ? Array.from(name)[0] : undefined;
  if (!first) return NO_NAME;
  // Symbols and emoji keep their own header. One shared "#" reopened: the server sorts "!" before
  // digits, "_" between Z and a, and emoji after every script, so "#" showed up several times.
  if (ALIF_FORMS.test(first)) return ALIF_HEADER;
  // One character: "ß".toUpperCase() is "SS".
  return Array.from(first.toUpperCase())[0];
  // ponytail: Arabic-script variants the server doesn't keep adjacent (Persian ک/ی vs ك/ي) stay
  // separate groups; folding them needs a locale-aware local sort (Intl.Collator), not a key map.
}

/** The list with a header row before each run of items that share a section letter. */
export function withSectionHeaders<T>(
  list: T[],
  nameOf: (item: T) => string | undefined
): Array<{ value: T | string; header: boolean }> {
  const rows: Array<{ value: T | string; header: boolean }> = [];
  let current: string | undefined;
  for (const item of list) {
    const letter = sectionLetter(nameOf(item));
    if (letter !== current) {
      current = letter;
      rows.push({ value: letter, header: true });
    }
    rows.push({ value: item, header: false });
  }
  return rows;
}
