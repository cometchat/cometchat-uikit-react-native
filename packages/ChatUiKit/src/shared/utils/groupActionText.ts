import { sentenceWithNames, withSentenceDirection } from "../helper/textDirection";

// ENG-41314: the sentence for a group member action ("X added Y"), built from the translated
// template (placeholders ${byName}/${onName}/${role}) or a simple fallback when the key has no
// translation. Names are isolated and the sentence takes the template's direction. Pure, so it
// can be tested without the data source.
//
// RTL parity (Android GroupActionText.kt): when the logged-in user did the action ("You added
// Sara") or had it done to them ("Ann added you"), the sentence uses its own template, because the
// verb changes with the person in most languages. `you` is the actor form, `youTarget` the target
// form (joined / left have none).
const ACTIONS: Record<string, { key: string; word: string; needsOn: boolean; you: string; youTarget?: string }> = {
  added: {
    key: "MESSAGE_LIST_ACTION_ADDED", word: "ADDED", needsOn: true,
    you: "MESSAGE_LIST_ACTION_YOU_ADDED", youTarget: "MESSAGE_LIST_ACTION_ADDED_YOU",
  },
  joined: { key: "MESSAGE_LIST_ACTION_JOINED", word: "JOINED", needsOn: false, you: "MESSAGE_LIST_ACTION_YOU_JOINED" },
  left: { key: "MESSAGE_LIST_ACTION_LEFT", word: "LEFT", needsOn: false, you: "MESSAGE_LIST_ACTION_YOU_LEFT" },
  kicked: {
    key: "MESSAGE_LIST_ACTION_KICKED", word: "KICKED", needsOn: true,
    you: "MESSAGE_LIST_ACTION_YOU_KICKED", youTarget: "MESSAGE_LIST_ACTION_KICKED_YOU",
  },
  banned: {
    key: "MESSAGE_LIST_ACTION_BANNED", word: "BANNED", needsOn: true,
    you: "MESSAGE_LIST_ACTION_YOU_BANNED", youTarget: "MESSAGE_LIST_ACTION_BANNED_YOU",
  },
  unbanned: {
    key: "MESSAGE_LIST_ACTION_UNBANNED", word: "UNBANNED", needsOn: true,
    you: "MESSAGE_LIST_ACTION_YOU_UNBANNED", youTarget: "MESSAGE_LIST_ACTION_UNBANNED_YOU",
  },
  scopeChanged: {
    key: "MESSAGE_LIST_ACTION_SCOPE_CHANGED", word: "MADE", needsOn: true,
    you: "MESSAGE_LIST_ACTION_YOU_SCOPE_CHANGED", youTarget: "MESSAGE_LIST_ACTION_SCOPE_CHANGED_YOU",
  },
};

/** Whether the logged-in user did the action (`actor`) or had it done to them (`target`). */
export type GroupActionSelf = { actor?: boolean; target?: boolean };

export function groupActionText(
  action: string,
  by: string | undefined,
  on: string | undefined,
  t: (key: string) => string,
  newScope = "",
  serverText = "",
  self: GroupActionSelf = {}
): string {
  const translated = (key: string) => {
    const s = t(key);
    return s === key ? undefined : s;
  };

  const spec = ACTIONS[action];
  // Server text, not a template: no placeholders to fill.
  if (!spec) return withSentenceDirection(serverText);

  // The actor form wins when the user is both. translate() already falls back to the kit's English
  // you-form, so the plain template is used only when no bundle at all has the key.
  const youKey = self.actor ? spec.you : self.target ? spec.youTarget : undefined;
  const fallback = action === "scopeChanged"
    ? `\${byName} ${t(spec.word)} \${onName} \${role}`
    : spec.needsOn
      ? `\${byName} ${t(spec.word)} \${onName}`
      : `\${byName} ${t(spec.word)}`;
  const role = newScope ? t(newScope.toUpperCase()) : "";
  const template = ((youKey && translated(youKey)) || translated(spec.key) || fallback)
    .replace("${role}", role)
    .trim();

  // A missing name reads "User" in the localized sentence. Not `serverText`: for an SDK-parsed
  // action that is the SDK's English "%s kicked %s" with the empty name left blank.
  const byName = by || "User";
  return sentenceWithNames(template, spec.needsOn ? { byName, onName: on || "User" } : { byName });
}
