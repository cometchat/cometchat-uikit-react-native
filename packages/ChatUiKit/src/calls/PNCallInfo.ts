import { CometChat } from "@cometchat/chat-sdk-react-native";
import { buildCallMessage } from "./CallMessage";

/**
 * The VoIP push packages' call payloads, and the one place that turns one into a
 * `CometChat.Call`.
 *
 * ## Why these types are declared here rather than imported
 *
 * `@cometchat/push-notifications-react-native` exports `PNCallInfo`, `PNCallEndEvent` and
 * `PNRingEndEvent` already — but it is an OPTIONAL peer (see package.json
 * `peerDependenciesMeta`), so it is absent from a chat-only install and `tsc` on this package
 * cannot resolve it. Even an `import type`, which emits no `require`, would fail to compile.
 * These are structural mirrors of the published types, kept deliberately loose: every field
 * but `sessionId` is optional on the real payload too, and native sends every field of the
 * ring payload as a STRING, so nothing here may assume a number or a boolean arrived as one.
 *
 * ## Why a hydrator exists at all
 *
 * A VoIP ring event is NOT a `CometChat.Call`. It is a flat payload lifted out of a push, and
 * everything downstream of it in the Kit speaks `CometChat.Call`: `CometChatConversations`
 * hands it to `CometChatHelper.getConversationFromMessage` and sets it as a conversation's last
 * message, `CometChatMessageList` inserts it as a message, and both read it through
 * `getSender()` / `getReceiverType()` / `getCategory()`. The Chat SDK's `CallListener` used to
 * deliver a real `Call` and that is the API being replaced, so the payload has to be poured
 * into one — ONCE, here, rather than three times at three call sites that would drift.
 *
 * Follows the same shape as `buildCallFromInitiated` in CometChatCallButtons, which does this
 * job for what `CometChatCalls.initiateCall` hands back.
 */

/** Mirrors `PNReceiverType`. */
export type PNReceiverTypeLike = "user" | "group";

/** Mirrors `PNCallInfo`, loosely — see the note above on string-typed native fields. */
export interface PNCallInfoLike {
  sessionId: string;
  callerUid?: string;
  callerName?: string;
  callerAvatar?: string;
  receiverId?: string;
  receiverType?: PNReceiverTypeLike | string;
  expiresAtMs?: number | string;
  isPeerCall?: boolean | string;
  source?: string;
  callType?: string;
  callAction?: string;
  /**
   * The server's id for the conversation this call belongs to, when the payload carries one.
   *
   * NOT on the published `PNCallInfo` today. The call push itself does carry `conversationId`
   * (the Android push SDK parses it into `IncomingCall.conversationId`, and the Android kit's
   * `CallRingingUtils.buildIncomingCall` takes it verbatim), so a push-package version that
   * surfaces it is plausible. Read when present, because the server's own value can never be
   * wrong; derived by {@link userConversationId} when absent.
   */
  conversationId?: string;
}

/** Mirrors `PNRingEndEvent` / `PNCallEndEvent`, which carry the same three fields. */
export interface PNCallLifecycleEventLike {
  sessionId: string;
  reason?: string;
  /**
   * The raw wire `callAction` {@link reason} was mapped from, lower-cased.
   *
   * ABSENT whenever no push ended the call — an answer, a decline, a filtered ring and a ring
   * window expiring on this device are all decided on the device, with no wire action to
   * report — so every read of it must fall back to {@link reason}.
   *
   * Worth reading anyway, because `reason` is lossier than this Kit's call statuses are:
   * `rejected`, `busy` and `ended` ALL arrive as the single reason `"declined"`, and the push
   * packages document this field as the only way to tell them apart. Taking `reason` at face
   * value is what made a call that merely ENDED render as one the user had REJECTED.
   */
  callAction?: string;
}

/**
 * The `CometChat.CALL_STATUS` a ring-ended / call-ended reason corresponds to.
 *
 * The push packages' reasons and the Chat SDK's call statuses are nearly the same vocabulary
 * but not quite: `"timedOut"` and `"failed"` have no Chat SDK status of their own, and
 * `"answered"` is not an end at all. Mapping them here keeps every call site from inventing
 * its own translation — and the bubble a hydrated call renders as is read straight off this
 * status, so getting it wrong shows up in the message list as the wrong call bubble.
 *
 * BOTH VOCABULARIES ARE ACCEPTED, deliberately. The arms below cover the push packages'
 * `PNEndReason` members (`answeredElsewhere`, `declined`, `timedOut`, `remoteEnded`,
 * `filtered`, …) AND the raw wire actions they are mapped from (`ongoing`, `rejected`, `busy`,
 * `ended`, `unanswered`), because `callStatusFromAction` below feeds the raw `callAction`
 * straight in. The two are near-synonyms but not the same strings, and a call site that has
 * only one of them must not have to know which.
 *
 * The default is INITIATED and must stay the OPTIMISTIC one: an unknown reason is a call this
 * Kit version has never heard of, and "the call exists, we know nothing terminal about it" is
 * the only honest thing left to say. It is explicitly not a licence to treat an unrecognised
 * reason as an ending — see {@link ringEndClosesIncomingCall}.
 */
export const callStatusFromReason = (reason?: string): string => {
  switch (reason) {
    case "rejected":
    case "declined":
      return CometChat.CALL_STATUS.REJECTED;
    case "cancelled":
      return CometChat.CALL_STATUS.CANCELLED;
    case "busy":
      return CometChat.CALL_STATUS.BUSY;
    case "unanswered":
    // The backend's own ring-expiry action, which is snake_case (the push packages' `timedOut`
    // is their name for it).
    case "timed_out":
    // A ring that ran out of time was not answered. The push packages distinguish the two
    // because one is the server's deadline and the other the device's, but the call record is
    // the same thing to a user: nobody picked up.
    case "timedOut":
      return CometChat.CALL_STATUS.UNANSWERED;
    case "answered":
    // Answered on ANOTHER of this user's devices — wire action `ongoing`. The call is live,
    // it is simply not live here, so ONGOING is the closest TRUE statement: `CALL_STATUS` has
    // no "answered elsewhere", and every other member would be a lie. REJECTED and
    // UNANSWERED both say nobody took the call when somebody did; ENDED says it is over when
    // it is still running; and the old fall-through to INITIATED said it was still ringing,
    // which is what left an answered-elsewhere call showing as an incoming call forever.
    case "answeredElsewhere":
    case "ongoing":
      return CometChat.CALL_STATUS.ONGOING;
    case "ended":
    // "The call was accepted but joining it failed" — over, and never ongoing. `ENDED` is the
    // closest true statement; there is no FAILED status.
    case "failed":
    // The generic end of the push packages' vocabulary: a live call that finished, or an
    // action that version could not classify. ENDED is exactly what it means.
    case "remoteEnded":
      return CometChat.CALL_STATUS.ENDED;
    // The package decided not to ring at all (this user's own outgoing call, a call addressed
    // to someone else, a ring whose deadline had already passed). NOTHING happened to the
    // call, so none of the terminal statuses is true and the optimistic default is correct.
    // Spelled out rather than left to fall through, so that the next person to read this
    // switch can see it was considered.
    case "filtered":
    default:
      return CometChat.CALL_STATUS.INITIATED;
  }
};

/**
 * The call status an end event stands for: the raw `callAction` where this Kit recognises it,
 * the `reason` otherwise.
 *
 * `reason` is lossy (`rejected`, `busy` and `ended` all arrive as `"declined"`, so a call that
 * merely ENDED read as one the user declined), and `callAction` is the documented way to tell
 * them apart. But `callAction` is an open wire string, absent whenever no push ended the call
 * (a local decline or timeout), and an action this build has never heard of maps to INITIATED,
 * which says nothing terminal. The push packages map every such unknown to a safe reason, so an
 * action that resolves to INITIATED is not trusted and the reason decides.
 */
export const callStatusFromEndEvent = (event?: {
  reason?: string;
  callAction?: string;
}): string => {
  const fromAction = event?.callAction ? callStatusFromReason(event.callAction) : undefined;
  return fromAction && fromAction !== CometChat.CALL_STATUS.INITIATED
    ? fromAction
    : callStatusFromReason(event?.reason);
};

/**
 * Reasons that genuinely mean the ring is over and the incoming-call screen must come down.
 *
 * Consulted through {@link ringEndClosesIncomingCall}, which is the whole decision.
 *
 * ## Why this is an allow-list of ENDINGS and not a deny-list of non-endings
 *
 * `CometChatIncomingCall` used to close on every reason except `"answered"`, which is what the
 * push package's own `onRingEnded` doc recommends. That guard shipped a P0: answering a call
 * makes the backend emit the `ongoing` action, the push packages map `ongoing` to
 * `"answeredElsewhere"` (`CometChatPushConstants.fromAction`), and `"answeredElsewhere"` is not
 * `"answered"` — so the ring-end for the user's OWN answer tore the screen down at the instant
 * they answered, and the call died.
 *
 * The lesson is not "add `answeredElsewhere` to the exception list". It is that the reason
 * vocabulary is LOSSY AND OPEN BY DESIGN: `PNEndReason` collapses `rejected`, `busy` and
 * `ended` into one member, `PNRingEndEvent.callAction` is typed as an open `string` so that
 * actions this version never heard of still arrive, and the push packages are an independently
 * versioned optional peer — a newer one can introduce a member this Kit build has no arm for.
 * A deny-list treats every such value as "the call is gone" and fails in the one direction
 * that is not recoverable. This fails the other way: an unrecognised reason leaves the screen
 * up, which the user can still decline, and which the next genuine terminal reason closes.
 *
 * Not in the list, and why:
 *  • `"answered"` — answered HERE; the accepted call is on its way to this very screen.
 *  • `"filtered"` — the package decided this call should never have rung. Nothing was missed
 *    and nothing ended; there is no call to throw away, and the screen is not up on this
 *    Kit's account (it never calls `notifyCallScreenOpen`), so closing it would be guesswork.
 *  • anything unrecognised — see above.
 *
 * `"answeredElsewhere"` IS in the list: the call is being handled on another device, so this
 * screen has nothing left to offer and must close — but as ONGOING, not as rejected.
 */
const RING_END_CLOSES_SCREEN = new Set<string>([
  // The caller gave up.
  "cancelled",
  // Nobody answered inside the ring window; `unanswered` is the raw wire twin of `timedOut`.
  "timedOut",
  "unanswered",
  // Declined — here, or by the far side. `rejected` / `busy` / `ended` are the raw wire
  // actions that all collapse into `declined`, accepted here too so that a package version
  // which passes the action through unmapped still closes the screen.
  "declined",
  "rejected",
  "busy",
  "ended",
  // The call is over, with nothing more specific to say.
  "remoteEnded",
  // Accepted, but the call could not be joined. There is nothing to answer any more.
  "failed",
  // Answered on another device.
  "answeredElsewhere",
  "ongoing",
]);

/**
 * Whether a ring-end event means `CometChatIncomingCall` should dismiss itself.
 *
 * The WHOLE decision, in one pure function, so it can be asserted without mounting a component
 * that needs native modules Jest has no bindings for — the same reason this file owns the
 * reason→status mapping instead of its three call sites.
 *
 * `answeredHere` comes first and beats every reason, which is the fix for the P0 above: this
 * device knows whether IT answered, and the reason string does not. A ring that ends after a
 * local answer ends BECAUSE of it.
 */
export const ringEndClosesIncomingCall = (
  reason: string | undefined,
  state?: {
    /** This screen has already started answering — tapped Answer, or already joined. */
    answeredHere?: boolean;
  }
): boolean => {
  if (state?.answeredHere) return false;
  return !!reason && RING_END_CLOSES_SCREEN.has(reason);
};

/** The `CometChat.CALL_STATUS` a ring payload's raw `callAction` corresponds to. */
export const callStatusFromAction = (callAction?: string): string => {
  if (!callAction) return CometChat.CALL_STATUS.INITIATED;
  if (callAction === "initiated") return CometChat.CALL_STATUS.INITIATED;
  return callStatusFromReason(callAction);
};

/**
 * PHP 8's "numeric string": what makes the backend's `$sender > $receiver` compare two uids as
 * NUMBERS rather than as strings. Uids may be all digits, and `"100" > "25"` is true in PHP 8
 * (numeric) but false in JavaScript (lexicographic) — so a plain `<` would put the pair the
 * other way round from the server for exactly the apps that use numeric uids.
 */
const PHP_NUMERIC_STRING = /^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?[ \t\n\r\v\f]*$/;

/** PHP 8's `strtolower`: ASCII-only and locale-independent. */
const phpStrToLower = (value: string): string =>
  value.replace(/[A-Z]/g, (c) => c.toLowerCase());

/**
 * The id the SERVER gives the 1:1 conversation between two users — the id every conversation row
 * the Kit renders is keyed by.
 *
 * A port of the backend's `ConversationCore::getUserConversationId($sender, $receiver)`
 * (`chat-api app/Lib/V3/Core/V2_0/ConversationCore.php:975-984`, and the same rule in the
 * `2020_12_02_765487_update_convoid_for_calls` migration): both uids lower-cased, then the
 * SMALLER one first, joined by `_user_`. It does not matter which uid is the sender — that is the
 * point of ordering them — so a call and every message in the same chat agree.
 *
 * Why the Kit needs its own copy: `CometChatHelper.getConversationFromMessage` does not derive a
 * conversation id. It copies the message's own `conversationId` field verbatim
 * (`chat-sdk-react-native src/lib/CometChatHelper.ts:64`, carried across by
 * `MessageController.trasformJSONMessge`'s `Object.assign`). A server message always has that
 * field; a call hand-built from a push payload has only what the Kit stamps on it, and a wrong
 * stamp names a conversation no row on screen has. The previous derivation put the CALLER first,
 * which on the callee produced `cometchat-uid-1_user_android` for a chat the server calls
 * `android_user_cometchat-uid-1` — and the conversations list inserted a duplicate row.
 *
 * The comparison follows PHP 8, not JavaScript: two numeric strings compare as numbers, anything
 * else byte-wise. Ties (`"01"` vs `"1"`) keep the given order, as PHP's `>` does.
 */
export const userConversationId = (senderUid: string, receiverUid: string): string => {
  const sender = phpStrToLower(String(senderUid));
  const receiver = phpStrToLower(String(receiverUid));
  const senderIsGreater =
    PHP_NUMERIC_STRING.test(sender) && PHP_NUMERIC_STRING.test(receiver)
      ? Number(sender) > Number(receiver)
      : sender > receiver;
  return senderIsGreater ? `${receiver}_user_${sender}` : `${sender}_user_${receiver}`;
};

/**
 * The conversation a call belongs to, as the server names it.
 *
 * `CometChatConversations` keys its rows by `conversationId` and looks them up with
 * `getListItem(id)`, so this has to be the server's id exactly or the call reads as activity in
 * a conversation the list does not have. In order of preference:
 *  1. the payload's own `conversationId`, when it has one — the server's value, so never wrong
 *     (Android's kit does the same with `IncomingCall.conversationId`);
 *  2. `group_<guid>` for a group;
 *  3. {@link userConversationId} of the caller and the callee for a 1:1. The payload names both —
 *     `callerUid` and `receiverId` — so which of the two this device is never has to be guessed,
 *     and the order they are passed in does not matter.
 */
export const conversationIdForCall = (
  info: PNCallInfoLike,
  loggedInUid?: string
): string | undefined => {
  if (info.conversationId) return String(info.conversationId);
  const receiverType = String(info.receiverType ?? "user");
  if (receiverType === CometChat.RECEIVER_TYPE.GROUP) {
    return info.receiverId ? `group_${info.receiverId}` : undefined;
  }
  const caller = info.callerUid;
  const callee = info.receiverId ?? loggedInUid;
  if (!caller || !callee) return undefined;
  return userConversationId(caller, callee);
};

/**
 * What was call `sessionId`, remembered from its ring.
 *
 * ## Why this exists
 *
 * A ring event (`onCallRinging`) carries the whole call: who is calling, who is being called,
 * audio or video. The END events do NOT — `PNCallEndEvent` and `PNRingEndEvent` are both
 * `{ sessionId, reason }` and nothing more. So a consumer that wants to show "missed call from
 * Alice" when a call is cancelled cannot build it from the end event alone, and the Chat SDK
 * `CallListener` it replaces handed a complete `Call` to `onIncomingCallCancelled`. This is
 * what closes that gap: the ring is remembered, and the end event looks the call back up.
 *
 * Module level, and shared, deliberately. A per-component cache would only know about rings
 * that arrived while that component was mounted — a message list opened after the phone started
 * ringing would miss the one call it most wants to show.
 *
 * Reads do NOT consume. `CometChatConversations` and `CometChatMessageList` both look the same
 * session up from their own `onCallEnded` handler, so a destructive read gave the info to
 * whichever ran first and starved the other (no row update, no call bubble).
 *
 * Still bounded, because this is a process-lifetime cache in a long-lived app: (1) at most
 * {@link CALL_MEMORY_LIMIT} entries, oldest dropped first; (2) an entry is dropped
 * {@link CALL_MEMORY_GRACE_MS} after its FIRST read — the end event has reached every handler
 * long before that — and expired entries are purged on every remember / recall, so no timer is
 * needed.
 */
const CALL_MEMORY_LIMIT = 20;
/** How long a call stays recallable after its first read. Handlers of one event run back to back. */
export const CALL_MEMORY_GRACE_MS = 30_000;
const rememberedCalls = new Map<string, { info: PNCallInfoLike; firstReadAt?: number }>();

const purgeExpiredCalls = (now: number): void => {
  rememberedCalls.forEach((entry, sessionId) => {
    if (entry.firstReadAt !== undefined && now - entry.firstReadAt > CALL_MEMORY_GRACE_MS) {
      rememberedCalls.delete(sessionId);
    }
  });
};

/** Remember a ringing call, so an end event for it can be hydrated. */
export const rememberCall = (info?: PNCallInfoLike): void => {
  if (!info?.sessionId) return;
  purgeExpiredCalls(Date.now());
  // Re-inserted rather than updated so the Map's insertion order is a true recency order.
  rememberedCalls.delete(info.sessionId);
  rememberedCalls.set(info.sessionId, { info });
  while (rememberedCalls.size > CALL_MEMORY_LIMIT) {
    const oldest = rememberedCalls.keys().next().value;
    if (oldest === undefined) break;
    rememberedCalls.delete(oldest);
  }
};

/**
 * Look a call back up by session id. Non-destructive: every reader of the same end event gets
 * the info; the entry is forgotten {@link CALL_MEMORY_GRACE_MS} after the first read.
 */
export const recallCall = (sessionId?: string): PNCallInfoLike | undefined => {
  if (!sessionId) return undefined;
  const now = Date.now();
  purgeExpiredCalls(now);
  const entry = rememberedCalls.get(sessionId);
  if (!entry) return undefined;
  if (entry.firstReadAt === undefined) entry.firstReadAt = now;
  return entry.info;
};

/**
 * A `CometChat.Call` built from a VoIP ring / call-lifecycle payload.
 *
 * Returns undefined for a payload with no session id: a call that cannot be named is one no
 * consumer can act on, and a `Call` with an undefined session id would silently key wrong
 * everywhere it was used.
 *
 * What is NOT here, deliberately: a message id. The payload carries none — the push is raised
 * from the call, not from the call's message — and the Chat SDK's `setId` takes a number, so
 * there is nothing honest to put in it. Inventing one would be worse than leaving it unset,
 * because a fabricated id could collide with a real message's. The identity the two consumers
 * key on is supplied instead: the conversations list matches on the conversation id
 * (`conversationIdForCall`, above),
 * and the message list matches on `muid`, which is set to the session id below.
 */
export const buildCallFromPNCallInfo = (
  info: PNCallInfoLike | undefined,
  options?: {
    /** This device's user, for the sender/receiver that `getConversationFromMessage` reads. */
    loggedInUser?: CometChat.User | null;
    /** Overrides the status derived from `callAction` — pass the end reason's status. */
    status?: string;
  }
): CometChat.Call | undefined => {
  const sessionId = info?.sessionId;
  if (!info || !sessionId) return undefined;

  const loggedInUser = options?.loggedInUser ?? undefined;
  const receiverType =
    String(info.receiverType ?? "") === CometChat.RECEIVER_TYPE.GROUP
      ? CometChat.RECEIVER_TYPE.GROUP
      : CometChat.RECEIVER_TYPE.USER;
  // `callType` is "audio" | "video" on the payload, which is already the Chat SDK's own call
  // type vocabulary. Audio is the safe default: a call rendered as audio that was video is a
  // cosmetic error, where an undefined type reaches the bubble factory as an unknown type.
  const callType = info.callType === "video" ? CometChat.CALL_TYPE.VIDEO : CometChat.CALL_TYPE.AUDIO;

  // For a 1:1 call the receiver is the callee; the payload names it, and this device is only
  // sometimes that callee (it is the CALLER for an `ongoing` payload addressed back to it).
  const receiverId =
    info.receiverId ??
    (receiverType === CometChat.RECEIVER_TYPE.USER ? loggedInUser?.getUid() : undefined);
  if (!receiverId) return undefined;

  // The caller, as a real `User`: `getConversationFromMessage` transforms the sender off the
  // message to work out who the conversation is WITH, and the message list's own
  // `bottomHandler` compares `getSender()?.getUid()` against the logged-in user to decide
  // whether a call is incoming or outgoing. A sender-less call would read as outgoing.
  let initiator: CometChat.User | undefined = loggedInUser;
  if (info.callerUid) {
    initiator = new CometChat.User(info.callerUid);
    // The name is set UNCONDITIONALLY, falling back to the UID. `User.getName()` is
    // `this.name.toString()` in the Chat SDK — on a user with no name it throws rather than
    // returning undefined, and both lists render a conversation's name without guarding it. A
    // ring payload with no `callerName` (a caller with no name set, or a trimmed payload) would
    // otherwise crash the conversations list rather than show a nameless row.
    initiator.setName(info.callerName || info.callerUid);
    if (info.callerAvatar) initiator.setAvatar(info.callerAvatar);
  }
  // (No caller named: the only payload shaped like that is one about this device's OWN call,
  // hence the logged-in user above.)

  // The receiver, likewise — the conversations list renders its row's name and avatar off the
  // conversation this produces.
  let receiver: CometChat.User | CometChat.Group;
  if (receiverType === CometChat.RECEIVER_TYPE.GROUP) {
    receiver = new CometChat.Group(receiverId, receiverId);
  } else if (loggedInUser && loggedInUser.getUid() === receiverId) {
    receiver = loggedInUser;
  } else {
    receiver = new CometChat.User(receiverId);
    // Same reason as the caller above: a name is mandatory, because getName() throws without
    // one. The payload never names the callee, so the UID is all there is.
    receiver.setName(receiverId);
  }

  // Both lists order by `sentAt`, and a call with no timestamp sorts to the top of time. The
  // payload carries no "initiated at", only the ring's expiry, so now is the honest answer: the
  // push arrived now.
  const call = buildCallMessage({
    sessionId,
    callType,
    receiverType,
    receiver,
    initiator,
    status: options?.status ?? callStatusFromAction(info.callAction),
    initiatedAt: Math.round(Date.now() / 1000),
  });

  // The server's id for this conversation — see `conversationIdForCall`. Getting this wrong is
  // not cosmetic: it is the only thing `getConversationFromMessage` reads to name the
  // conversation, so a wrong id inserts a second row for a chat the user already has.
  const conversationId = conversationIdForCall(info, loggedInUser?.getUid());
  if (conversationId) call.setConversationId(conversationId);

  // The de-duplication key, standing in for the message id this call has none of.
  // `CometChatMessageList.addToMessageList` matches an incoming message against the list by
  // `id` OR `muid` and UPDATES the match instead of inserting; with neither, the ring bubble
  // and the SAME call's end bubble become two rows, and `keyExtractor` falls back to the list
  // index for its React key. The session id is unique per call and is what both events name,
  // so a ring and its end hydrate to the same `muid` and collapse onto one bubble.
  call.setMuid(sessionId);

  return call;
};
