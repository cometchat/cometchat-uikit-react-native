import { CometChat } from "@cometchat/chat-sdk-react-native";
import { MessageTypeConstants } from "../shared/constants/UIKitConstants";
import { getUnixTimestampInMilliseconds } from "../shared/utils/CometChatMessageHelper";
import { isOfflineOn, sdkConnected } from "../shared/offline/gate";
import { CallingPackage } from "./CallingPackage";
import { buildCallFromInitiated } from "./InitiatedCall";
import { EndRingingCallResult, endRingingCall, sessionTypeForCallType } from "./PreparedSession";

/**
 * Placing and withdrawing a call, in ONE place.
 *
 * The React Native counterpart of the Android kit's `CallInitiationUtils`
 * (`chatuikit-core/.../utils/CallInitiationUtils.kt`): every entry point that places a call —
 * `CometChatCallButtons`, `CometChatCallLogs`' redial, and an app's own screen such as the sample
 * app's user details — goes through {@link CallInitiationUtils.initiateCall}, and every caller
 * cancel through {@link CallInitiationUtils.endCall}.
 *
 * It exists because each of those entry points used to carry its own copy, and the copies
 * drifted in exactly the two places that matter: Call Logs' redial never got `isPeerCall`, and its
 * cancel called `CometChatCalls.endCall` directly, so a call placed from the Calls tab left the
 * callee ringing after the caller hung up. Neither is visible at the call site.
 */

/** What {@link CallInitiationUtils.initiateCall} resolves with. It never rejects. */
export type InitiateCallOutcome =
  | { kind: "initiated"; call: CometChat.Call }
  /** `call` is the call that was not placed (no session), for `ccCallFailed`. */
  | { kind: "failed"; error: any; call: CometChat.Call };

export interface InitiateCallOptions {
  /** The callee's uid, or the group's guid. */
  receiverId: string;
  /** `CometChat.RECEIVER_TYPE.USER` or `CometChat.RECEIVER_TYPE.GROUP`. */
  receiverType: string;
  /** `"audio"` or `"video"` (`CometChat.CALL_TYPE` / `CallTypeConstants`). */
  callType: string;
  /** The callee, for the name and avatar the outgoing screen renders. */
  receiver?: CometChat.User | CometChat.Group;
  /**
   * This device's user, so the call reads as outgoing wherever a sender is compared. Looked up
   * with `CometChat.getLoggedinUser()` when not given.
   */
  sender?: CometChat.User | null;
}

const isGroup = (receiverType?: string) => receiverType === CometChat.RECEIVER_TYPE.GROUP;

/** `"audio"` or `"video"`, whichever spelling of the type the caller holds. */
const mediaTypeOf = (callType?: string): "audio" | "video" =>
  String(callType ?? "").toLowerCase() === "audio" ? "audio" : "video";

/**
 * The settings `initiateCall` PREPARES the caller's session with.
 *
 * ## Why here, and only here
 *
 * `initiateCall` is what prepares the caller's session — it ends in
 * `beginPrepareWithTokenGeneration(sessionId, normalizeSessionSettings(sessionSettings), …)` — and
 * a prepared session runs on these settings for the rest of its life. Nothing later can change
 * them: `CometChatOutgoingCall`'s `connect(sessionId, …)` short-circuits on the session this
 * already prepared and discards whatever it is handed, and a promoted session ignores the call
 * screen's own settings. So both values below have to land HERE.
 *
 *  • `sessionType` — `initiateCall`'s `type` only goes into the REST body. Left out, the prepare
 *    takes the SDK default (`VIDEO`) and an audio call opens the caller's camera.
 *  • `isPeerCall: true` for a 1:1 — the Android position: its `CallInitiationUtils` sets
 *    `setPeerCall(true)` on the prepare, and its ongoing-call screen joins with
 *    `setPeerCall(callWorkFlow == CallWorkFlow.DEFAULT)`, i.e. peer for every default 1:1 call.
 *    It is what makes the caller's release of its prepared session end the ROOM
 *    (`isPeerCall && !forceLeave -> endConference()`), so a cancel after the callee's device has
 *    pre-joined tears that room down and the callee's ring stops. Measured on device: the
 *    callee's ring cleared 1.4-3.5s after the caller's cancel with the flag, 28-38s (the local
 *    ring expiry) without it; answer and hang-up both verified with it, and hang-up correctly
 *    ends a 1:1 for both sides. Never set for a group: a group call must survive any one member
 *    leaving.
 */
const sessionSettingsFor = (
  callType: string,
  receiverType: string
): { sessionType: "VIDEO" | "VOICE"; isPeerCall?: true } => ({
  sessionType: sessionTypeForCallType(mediaTypeOf(callType)),
  ...(isGroup(receiverType) ? {} : { isPeerCall: true as const }),
});

/**
 * Place a call through `CometChatCalls.initiateCall` and hand back the Kit's `CometChat.Call`.
 *
 * Creates the call on the backend (which rings the callee) and prepares this device's session
 * with {@link sessionSettingsFor}. `initiateCall` NEVER rejects — a failure comes back as
 * `error` on its `{ data, error }` result, so a `.catch` alone would swallow every one of them —
 * and neither does this: every failure, including a missing Calls SDK and a synchronous throw from
 * the untyped package handle, resolves as `{ kind: "failed", error, call }`. Its flat `InitiatedCall`
 * POJO is poured into a real `CometChat.Call` by `buildCallFromInitiated`, because the outgoing
 * screen and the `ccOutgoingCall` event both speak `CometChat.Call`.
 *
 * Emits nothing and opens no screen: what to show is the caller's decision, exactly as on
 * Android.
 */
const initiateCall = async (options: InitiateCallOptions): Promise<InitiateCallOutcome> => {
  const { receiverId, receiverType, callType, receiver } = options;
  const calls = CallingPackage.CometChatCalls as any;
  let sender = options.sender ?? undefined;
  const failed = (error: any): InitiateCallOutcome => ({
    kind: "failed",
    error,
    call: buildCallFromInitiated(undefined, callType, receiverId, receiverType, receiver, sender),
  });
  if (!CallingPackage.isCallingPackageInstalled || typeof calls?.initiateCall !== "function") {
    return failed(
      new CometChat.CometChatException({
        code: "CALLS_SDK_UNAVAILABLE",
        message: "Calling requires @cometchat/calls-sdk-react-native. Install it to place calls.",
      })
    );
  }

  // Looked up BEFORE the request: the callee starts ringing the moment the call exists, so
  // nothing should stand between `initiateCall` returning and the outgoing screen opening.
  if (!sender) {
    sender = (await CometChat.getLoggedinUser().catch(() => null)) ?? undefined;
  }

  try {
    const result = await calls.initiateCall(receiverId, {
      type: mediaTypeOf(callType),
      receiverType: isGroup(receiverType) ? "group" : "user",
      sessionSettings: sessionSettingsFor(callType, receiverType),
    });
    if (result?.error) {
      if (result.error?.name === "USER_NOT_LOGGED_IN") {
        // `CallingExtension` logs the Calls SDK in after the Chat SDK login. This means that did
        // not happen or did not succeed (offline at login, a revoked auth token, an unreachable
        // host) — a real fault with a real cause, worth naming.
        console.log(
          "[CallInitiationUtils] the Calls SDK has no logged-in user; see CallingExtension's login"
        );
      }
      return failed(result.error);
    }
    return {
      kind: "initiated",
      call: buildCallFromInitiated(
        result?.data,
        callType,
        receiverId,
        receiverType,
        receiver,
        sender
      ),
    };
  } catch (e) {
    console.log("[CallInitiationUtils] initiateCall threw", e);
    return failed(e);
  }
};

/**
 * End a call that is still RINGING — the caller's cancel, or a ring that went unanswered.
 *
 * Use this, never `CometChatCalls.endCall` directly. A ringing caller always holds the session
 * `initiateCall` prepared, and `endCall` finding that session announces into the room and returns
 * `{ error: null }` WITHOUT making its `PUT /calls/{sessionId}` — so the server never hears of the
 * cancel and the callee's phone rings on. `endRingingCall` gives the prepared session up and then
 * WAITS until `endCall`'s own guard no longer matches — for a 1:1 (a peer session) the release
 * does not move the session's phase until the server's CONFERENCE_DESTROYED echo, about a second
 * later — so the request is really made (ENG-41340 / ENG-41343 / ENG-41350; see `endRingingCall`
 * in `PreparedSession.ts`, which also logs which path ran).
 *
 * Never rejects; a failure comes back as `error` on the result, and `requestSent` says whether the
 * `PUT` went out at all. Resolves `undefined` when there is nothing to end (no session id, or no
 * Calls SDK). Can take up to `END_CALL_RELEASE_SETTLE_MS` (3s) to resolve: dismiss the UI first.
 */
const endCall = (
  sessionId: string | undefined,
  status: "rejected" | "cancelled" | "busy" | "unanswered" = "cancelled"
): Promise<EndRingingCallResult | undefined> => {
  if (!CallingPackage.isCallingPackageInstalled) return Promise.resolve(undefined);
  return endRingingCall(CallingPackage.CometChatCalls as any, sessionId, status);
};

/**
 * The `meeting` custom message that STARTS A GROUP CALL in this Kit.
 *
 * A group call never goes through {@link CallInitiationUtils.initiateCall}: that places a RINGING
 * call, and a group call is a meeting — a message in the group whose `customData.sessionId` is the
 * group's guid, which the members join from its bubble and the caller's outgoing screen hands
 * straight over to (it treats a meeting as already connected). `CometChatCallButtons` and Call
 * Logs' redial both start group calls with this, so the two cannot drift; send it with
 * `CometChatUIKit.sendCustomMessage` so the message list and conversations hear of it.
 *
 * Moved verbatim from `CometChatCallButtons.makeCall`, including its second `setMetadata`, which
 * replaces the first and so drops `pushNotification`; preserved as shipped.
 *
 * @internal Not on {@link CallInitiationUtils}, and not re-exported from the calls barrel.
 */
export const buildGroupMeetingMessage = (
  group: CometChat.Group,
  callType: string,
  sender?: CometChat.User | null
): CometChat.CustomMessage => {
  const guid = group.getGuid();
  const customData = {
    callType: callType,
    sessionId: guid,
  };
  const customMessage: CometChat.CustomMessage = new CometChat.CustomMessage(
    guid,
    CometChat.RECEIVER_TYPE.GROUP,
    MessageTypeConstants.meeting,
    customData
  );
  customMessage.setCategory(CometChat.CATEGORY_CUSTOM as CometChat.MessageCategory);
  customMessage.setMuid(String(getUnixTimestampInMilliseconds()));
  customMessage.setSender(sender as CometChat.User);
  customMessage.setReceiver(group);
  customMessage.setMetadata({
    ...customMessage.getMetadata(),
    incrementUnreadCount: true,
    pushNotification: MessageTypeConstants.meeting,
  });
  customMessage.shouldUpdateConversation(true);
  customMessage.setMetadata({ incrementUnreadCount: true });
  customMessage.setCustomData(customData);
  return customMessage;
};

/**
 * Why a group call must NOT start now, or `undefined` when it may (ENG-57334).
 *
 * A call invite is worth nothing once it is late, so the meeting message never joins the offline
 * queue. Queued, the send stays unanswered until the connection returns, and the caller would
 * then open the outgoing-call screen and invite the whole group minutes after the tap, with a
 * push, without the user asking. Both places that start a group call —
 * `CometChatCallButtons` and Call Logs' redial — check this before sending
 * {@link buildGroupMeetingMessage}, and report the returned error the way a refused
 * `initiateCall` is reported (`ccCallFailed` with `{ error }`, and `onError`).
 * (Android 6.3.0 queues it - parity gap recorded on purpose.)
 *
 * @internal Not on {@link CallInitiationUtils}, and not re-exported from the calls barrel.
 */
export const groupCallOfflineRefusal = (): CometChat.CometChatException | undefined => {
  if (!(isOfflineOn() && sdkConnected() === false)) return undefined;
  return new CometChat.CometChatException({
    code: "ERROR_NO_INTERNET",
    name: "ERROR_NO_INTERNET",
    message: "A call cannot be started without a connection.",
  });
};

export const CallInitiationUtils = {
  initiateCall,
  endCall,
  sessionSettingsFor,
};
