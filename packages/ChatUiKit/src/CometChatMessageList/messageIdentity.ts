/**
 * One definition of "these two rows are the same message", shared by every path that puts
 * messages into `CometChatMessageList`'s list.
 *
 * The list already enforced this identity in two places — `addToMessageList`'s de-duplication
 * (an incoming socket/UI-event message UPDATES a matching row instead of appending a second
 * one) and the gap-rebuild's `alreadyPresent` check — but NOT in the third: the page merge in
 * `getPreviousMessages`, which concatenated whatever `fetchPrevious()` returned onto the list
 * it already held. That path had a de-duplication filter, but it was gated behind
 * `isAgenticUser`, so every other conversation merged blind.
 *
 * Blind is only safe while a page is guaranteed to be new, and it is not: a re-fetch that
 * returns a page the list already holds (a rebuilt request whose cursor is back at the newest
 * message, a second `onEndReached` landing on the same page) appends the whole page a second
 * time. Observed on device (iPhone 17 Pro simulator, 5 Nov 2026): a 30-message conversation
 * grew to 60 and then 90 rows, every message present two and three times, with
 * `keyExtractor` handing React literally identical keys (`id_447419`, `445605_1793605301361`,
 * …) — "Encountered two children with the same key". Call bubbles duplicated along with
 * everything else, which is what a cancelled call appearing twice actually is: not a second
 * insert of the call, but a second copy of the page the call sits in.
 *
 * The identity is `id` OR `muid`, matching `addToMessageList` exactly:
 *  - `id` is the server's, and is the only identity a fetched message has.
 *  - `muid` is the client's, and is the only identity a message that has not been accepted by
 *    the server yet has — a pending send, or a hand-built `CometChat.Call` from
 *    `buildCallFromInitiated` / `buildCallFromPNCallInfo`, whose `muid` is the call's session
 *    id. Matching on it is what lets a fetched page replace the local optimistic row rather
 *    than sit next to it.
 * Both are read defensively through getter-or-field, because the list legitimately holds both
 * real SDK models and the hand-built Calls the calling flow inserts.
 */

/** The server id of a message, however it is carried. `undefined` when it has none yet. */
export const messageIdOf = (message: any): string | undefined => {
  const id = typeof message?.getId === "function" ? message.getId() : message?.id;
  return id === undefined || id === null || id === "" ? undefined : String(id);
};

/** The client id of a message, however it is carried. `undefined` when it has none. */
export const messageMuidOf = (message: any): string | undefined => {
  const muid =
    message?.muid ?? (typeof message?.getMuid === "function" ? message.getMuid() : undefined);
  return muid === undefined || muid === null || muid === "" ? undefined : String(muid);
};

/** True when `a` and `b` are the same message by server id or by client id. */
export const isSameMessage = (a: any, b: any): boolean => {
  const aId = messageIdOf(a);
  const bId = messageIdOf(b);
  if (aId !== undefined && bId !== undefined && aId === bId) return true;
  const aMuid = messageMuidOf(a);
  const bMuid = messageMuidOf(b);
  return aMuid !== undefined && bMuid !== undefined && aMuid === bMuid;
};

/**
 * The members of `incoming` that `existing` does not already hold, in order, with any repeat
 * inside `incoming` itself dropped too.
 *
 * Returns `incoming` itself when nothing is filtered, so an unchanged page does not force a
 * new array through the list's render path.
 */
export const withoutMessagesAlreadyInList = <T,>(incoming: T[], existing: any[]): T[] => {
  if (!Array.isArray(incoming) || incoming.length === 0) return incoming;

  const seenIds = new Set<string>();
  const seenMuids = new Set<string>();
  const remember = (message: any) => {
    const id = messageIdOf(message);
    if (id !== undefined) seenIds.add(id);
    const muid = messageMuidOf(message);
    if (muid !== undefined) seenMuids.add(muid);
  };
  (Array.isArray(existing) ? existing : []).forEach(remember);

  let dropped = false;
  const kept = incoming.filter((message: any) => {
    const id = messageIdOf(message);
    const muid = messageMuidOf(message);
    if ((id !== undefined && seenIds.has(id)) || (muid !== undefined && seenMuids.has(muid))) {
      dropped = true;
      return false;
    }
    remember(message);
    return true;
  });

  return dropped ? kept : incoming;
};
