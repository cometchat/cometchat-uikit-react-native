let __listenerIdCounter = 0;
import { CometChat } from "@cometchat/chat-sdk-react-native";
import React, { JSX, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Text, TouchableOpacity, View } from "react-native";
import {
  MessageCategoryConstants,
  MessageTypeConstants,
} from "../../shared/constants/UIKitConstants";
import { CometChatUIEventHandler } from "../../shared/events/CometChatUIEventHandler/CometChatUIEventHandler";
import { CometChatSoundManager } from "../../shared/resources";
import { CometChatAvatar } from "../../shared/views";
import { CallUIEvents } from "../CallEvents";
import { CallingPackage } from "../CallingPackage";
import { CometChatOngoingCall } from "../CometChatOngoingCall";
import { callEndedIsRealEnding, sessionTypeForCallType } from "../PreparedSession";
import { CallInitiationUtils } from "../CallInitiation";
import {
  CALL_STATUS_POLL_MS,
  readCallStatus,
  RING_OVER_STATUSES,
  ROOM_CLOSE_STATUS_READ_TIMEOUT_MS,
  setRingingOutgoingCall,
} from "../RingingCall";
import { useTheme } from "../../theme";
import { Icon } from "../../shared/icons/Icon";
import { deepMerge } from "../../shared/helper/helperFunctions";
import { OutgoingCallStyle } from "./styles";
import { DeepPartial } from "../../shared/helper/types";
import { useCometChatTranslation } from "../../shared/resources/CometChatLocalizeNew";
import { SafeAreaView } from "react-native-safe-area-context";
import { LayoutDirectionContext, directionStyle, useComponentLayoutDirection } from "../../shared/helper/layoutDirection";
import { stripBidiControls } from "../../shared/helper/textDirection";

const CometChatCalls = CallingPackage.CometChatCalls;

/**
 * How long this screen lets a call ring before giving up on it.
 *
 * The Chat SDK used to end an unanswered call after 45 seconds entirely on its own: nothing in
 * the Kit armed a timer, and `onOutgoingCallRejected` simply arrived. `CometChatCalls` has NO
 * such timeout — a call nobody answers rings until somebody hangs up — so the deadline has to
 * live here, and 45 seconds is deliberately the same 45 seconds, so the migration does not
 * also change how long a phone rings.
 *
 * Deliberately not a prop: a configurable ring length is a public API decision, and the only
 * thing wave 1 owes the flow is not losing the deadline it used to get for free.
 */
const RING_TIMEOUT_MS = 45_000;

/**
 * How far ahead of this screen's own deadline the CALLEE's ring deadline can fire.
 *
 * The callee's ring window is anchored to the server's `initiatedAt` plus the ring timeout, so
 * every device stops together; this screen's 45 seconds count from when `initiateCall` RETURNED,
 * which is later by the request's round trip and the screen mounting. So the callee gives up
 * first — measured at about 43.5s — and its release of its peer pre-join destroys the room, which
 * reaches this screen as `onConnectionClosed` BEFORE `giveUpOnUnansweredCall` runs.
 *
 * And that close is indistinguishable from a decline through anything the Calls SDK delivers:
 * `onConnectionClosed` has no payload, a prepared remote's leave publishes nothing, the
 * `cc-calls-internal-event` announce is dropped, and `getCallDetails` throws. So the screen reads
 * the call's status first (`readCallStatus`, bounded): a status that already says how the ring
 * ended is mirrored as it is. Only when it still says `initiated`, or can't be read, does this
 * device's own clock decide: a room close inside the last {@link CALLEE_DEADLINE_LEAD_MS} of the
 * ring is then treated as the ring running out. The remaining cost: a human decline whose
 * `rejected` has not reached the server yet, in those last few seconds, is recorded as unanswered.
 */
const CALLEE_DEADLINE_LEAD_MS = 5_000;

/**
 * Props for the CometChatOutgoingCall component.
 *
 * @interface CometChatOutgoingCallInterface
 */
export interface CometChatOutgoingCallInterface {
  /** Lays this component out `"ltr"` or `"rtl"`, overriding the kit's global `layoutDirection`. Not set = inherit. */
  layoutDirection?: "ltr" | "rtl";
  /**
   * The outgoing call object, can be a CometChat.Call or CometChat.CustomMessage.
   */
  call?: CometChat.Call | CometChat.CustomMessage | any;
  /**
   * Action to be performed on click of the cancel/reject button.
   * Provides the CometChat.Call object as argument.
   */
  onEndCallButtonPressed?: (call: CometChat.Call) => void;
  /**
   * Flag to disable sound for the call.
   */
  disableSoundForCalls?: boolean;
  /**
   * Custom sound for the call.
   */
  customSoundForCalls?: string;
  /**
   * Custom call settings builder instance.
   */
  callSettingsBuilder?: typeof CometChatCalls.CallSettingsBuilder;
  /**
   * Custom style overrides for the outgoing call component.
   */
  style?: DeepPartial<OutgoingCallStyle>;
  /**
   * Custom view for the title section.
   */
  TitleView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /**
   * Custom view for the subtitle section.
   */
  SubtitleView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /**
   * Custom view for the avatar section.
   */
  AvatarView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /**
   * Custom view for the end call button.
   */
  EndCallView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /**
   * Callback fired when an error occurs.
   * @param {CometChat.CometChatException} error - The error object.
   */
  onError?: (error: CometChat.CometChatException) => void;
}

/**
 * CometChatOutgoingCall component.
 *
 * This component handles the UI for an outgoing call by playing sound,
 * rendering call details and providing an end call action. It listens to call events
 * to update the UI based on the call's state.
 *
 * @param {CometChatOutgoingCallInterface} props - Component configuration props.
 * @returns {JSX.Element} The rendered outgoing call UI.
 */
export const CometChatOutgoingCall = (props: CometChatOutgoingCallInterface): JSX.Element => {
  const {
    call,
    customSoundForCalls,
    disableSoundForCalls,
    onEndCallButtonPressed,
    callSettingsBuilder,
    style,
    TitleView,
    SubtitleView,
    AvatarView,
    EndCallView,
    onError,
  } = props;
  // ENG-41333: own setting → enclosing component → global; drives the root and the context.
  const direction = useComponentLayoutDirection(props.layoutDirection);

  // State to track whether the call is connected.
  const [isCallConnected, setCallConnected] = useState(false);
  // This screen's name on the UI event bus, minted once PER INSTANCE. It used to be module-scoped
  // and never removed: the bus replaces listeners by name, so each new outgoing screen silently
  // overwrote the last one's `ccCallFailed` handler, and the last screen's handler outlived it —
  // a later `ccCallFailed` (a NEW call failing to initiate, before any screen exists for it) ran
  // the dead screen's closure and its stale `onError`. Same fix as CometChatCallButtons.
  const [listenerId] = useState(
    () => "callListener_" + Date.now() + "_" + ++__listenerIdCounter
  );

  // Controls visibility of this modal.
  const [isModalVisible, setModalVisible] = useState(true);

  // Whether the callee's device has started RINGING, as opposed to merely being called.
  // Until this flips, the caller cannot tell "their phone is ringing" from "their phone
  // never got the call" — the whole point of §9.5 (RN-BUG-09).
  const [isRemoteRinging, setRemoteRinging] = useState(false);

  const ongoingCall = useRef<CometChat.Call | CometChat.CustomMessage>(undefined);
  const callSessionId = useRef<string>(undefined);
  const callListener = useRef<any>(null);
  const callSettings = useRef<any>(null);
  const isCallEnded = useRef<null | boolean>(undefined);

  // A ref mirror of isCallConnected, because the session-bus handlers are registered from a
  // `[]`-dependency effect and would otherwise close over `false` for the whole call: the same
  // bus events mean "declined" while ringing and "hung up" once connected, and reading stale
  // state there would emit a rejection for a call that had been answered.
  const isCallConnectedRef = useRef(false);

  // The session THIS screen joined for signalling, and therefore the only one it is allowed to
  // release. Undefined until that join is made, and cleared the moment it is given up — see
  // connectForRinging and releasePreparedSession.
  const preparedSessionId = useRef<string | undefined>(undefined);

  // The ring deadline, armed only while this screen is actually ringing. See RING_TIMEOUT_MS.
  const ringDeadline = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // When that deadline was armed — this screen's clock for the ring. See CALLEE_DEADLINE_LEAD_MS.
  const ringStartedAt = useRef<number | undefined>(undefined);

  // The call-status poll (see pollCallStatus), and whether one of its reads is still out.
  const statusPoll = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const statusReadInFlight = useRef(false);
  // Unregisters this ring from CometChatUIKit.logout() (see endForLogout).
  const unregisterRing = useRef<(() => void) | undefined>(undefined);
  // Set once SOMETHING has decided how this ring ended: an answer, this user's cancel, the
  // deadline, a status read, a logout, a failure, the unmount. A status read that lands after it
  // must do nothing — clearing the poll's timer cannot recall a read already in flight.
  const ringSettled = useRef(false);
  // A room close is reading the status before it decides (see onRemoteEnded), and the promise of
  // that decision, which settles only after any request it sends has: what a logout mid-read awaits.
  const roomCloseReading = useRef(false);
  const roomCloseDecision = useRef<Promise<unknown> | undefined>(undefined);

  const theme = useTheme();
  const { t } = useCometChatTranslation();

  // Merge default and custom styles for the outgoing call.
  const outgoingCallStyle = useMemo(() => {
    return deepMerge(theme.outgoingCallStyle, style ?? {});
  }, [theme.outgoingCallStyle, style]);

  function checkIfDefaultCall(call: CometChat.BaseMessage): boolean {
    return call.getCategory() === MessageCategoryConstants.call;
  }

  /**
   * Ends the call if required by checking if it is a default call.
   */
  const endCallIfRequired = () => {
    if (!call || !checkIfDefaultCall(call)) return;

    // The call is ending now, by whatever route got here. onUserLeft can reach this while the
    // screen is still ringing (the callee's prepared device leaving the conference), so the
    // deadline has to go here too and not only on the answered path.
    clearRingDeadline();

    // DISMISS THE UI FIRST, THEN TELL THE BACKEND — never the other way round.
    //
    // This used to emit ccCallEnded only inside `CometChat.endCall(...).then()`. That call is
    // DEPRECATED, and in the Calls SDK 5.1 flow the call is created by `CometChatCalls`, so the
    // Chat SDK has no record of it and the promise REJECTS. The `.catch` only logged, so
    // ccCallEnded was never emitted, CometChatCallButtons never cleared showOutgoingCallScreen,
    // and the user was left on a dead call view — a black screen that Back and even relaunching
    // could not clear, recoverable only by force-stopping the app (RN-BUG-22).
    //
    // Hanging up is a local action. It must not depend on a network call succeeding, least of
    // all a deprecated one.
    (call as CometChat.Call).setStatus("ended");
    if (!isCallEnded.current) {
      CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallEnded, { call });
    }
    isCallEnded.current = true;

    // What actually ends the call in the new flow: leave the media session.
    //
    // AND NOTHING ELSE. Wave 1 also made a best-effort `CometChat.endCall(sessionId)` here for
    // backends still recording call status through the Chat SDK; that API is deprecated and is
    // gone. Nothing is lost by its going: in this flow the call was created by `CometChatCalls`
    // and the Chat SDK had no record of it, so the request rejected on every call — which is
    // precisely why its result was already ignored. `endSession()` leaves the session and the
    // backend records the end from the session itself. There is deliberately no
    // `endCall(sessionId, status)` alternative here either: `EndCallStatus` is
    // 'rejected' | 'cancelled' | 'busy' | 'unanswered', all four of which describe a call that
    // never connected, and this one did.
    try {
      CometChatCalls.endSession();
    } catch (e) {
      console.log("[CometChatOutgoingCall] endSession failed", e);
    }
  };

  /**
   * The session ID of the call this screen is showing.
   *
   * A default call carries it directly; a meeting hides it in the custom data, which is exactly
   * how the hand-over to CometChatOngoingCall reads it further down.
   */
  const resolveSessionId = (c: any): string | undefined => {
    if (!c) return undefined;
    if (c.getType?.() === MessageTypeConstants.meeting) {
      return (c.getCustomData?.() as any)?.sessionId;
    }
    return c.getSessionId?.() ?? c["sessionId"];
  };

  /**
   * Whether this call is `"audio"` or `"video"`, read the same way for both the readers that
   * need it.
   *
   * A meeting hides it in the custom data, exactly as the session id is hidden there. Hoisted
   * out of the settings builder below so that `connectForRinging` reads it from ONE place: the
   * two must agree, because what the pre-join is told and what the call settings say are now
   * the same call's media type, and they disagreed once already (see `sessionTypeForCallType`).
   */
  const resolveCallType = (c: any): string | undefined => {
    if (!c) return undefined;
    return c?.getType?.() === MessageTypeConstants.meeting
      ? c["customData"]?.["callType"]
      : c?.getType?.();
  };

  /**
   * Join the ringing call's own session for SIGNALLING ONLY, so this screen can see the
   * callee's device arrive.
   *
   * This is the whole of RN-BUG-09, and the part the first attempt at it got wrong.
   * "Their phone is ringing" is published as `onParticipantConnected`, and that event is
   * published on the CALL SESSION's bus: the Calls SDK raises it from its own conference
   * listener when a REMOTE joins advertising `joinState: 'prepared'`
   * (calls-sdk-react-native 5.1.0-alpha.1, `onUserJoined` -> `announcePreparedRemote`, which
   * publishes with the force flag so it arrives even while the local session is merely
   * prepared and the public event bus is otherwise silent). A client that holds no connection
   * to that session is in no conference and has no such listener, so it receives nothing —
   * which is why subscribing alone, without joining, was a no-op for exactly the window it
   * was meant to cover. This screen never opened a session while ringing: it built one only
   * after `onOutgoingCallAccepted`.
   *
   * `connect()` is the signalling-only join: it verifies a token, opens the connection and
   * joins the conference as `prepared`. No microphone, no camera, no permission prompt, no
   * `onSessionJoined`, and the other participants do not see us. It is the same single call
   * the push SDK's voip package makes on the CALLEE, where it is heavily device-proven.
   *
   * Everything here is best effort. A caller whose signalling join fails must still place and
   * complete the call exactly as before — the screen then simply keeps saying "Calling...",
   * which is the behaviour this fix improves on, not a regression of it.
   */
  const connectForRinging = (sessionId?: string) => {
    const calls = CometChatCalls as any;
    // Pre-5.1 Calls SDKs have no signalling-only join at all, so there is nothing to do and
    // the call proceeds exactly as before. One check, one place to delete later.
    if (!sessionId || typeof calls?.connect !== "function") return;
    // Set BEFORE the join: the SDK owns a session from the moment connect() is called, so a
    // hang-up that lands while the prepare is still in flight must still be able to cancel it.
    preparedSessionId.current = sessionId;
    try {
      calls
        // The session type, for the case where THIS call is what prepares the session.
        //
        // NOT where the Kit's own outgoing calls get their media type, and it cannot be: by
        // the time this runs, `CometChatCallButtons` has already called `initiateCall`, which
        // prepares the session itself — and `connect()` short-circuits on an already-active
        // session of the same id, returning before any prepare and DISCARDING these settings.
        // That is why passing `sessionType` here looked provably correct at the call site and
        // changed nothing on device: the caller's type lands at `initiateCall`, and that is
        // where it is now set.
        //
        // Still passed, because this call is not always a no-op — an app that reaches this
        // screen without having gone through `initiateCall` (its own call object, a custom
        // flow) really does prepare here, and then an untyped pre-join would make an audio call
        // run as video once promoted. See `sessionTypeForCallType` for why the type cannot be
        // corrected after the prepare.
        //
        // `sessionType` ONLY — and `isPeerCall` is deliberately not passed HERE, which is not the
        // same as the caller's session being unflagged. A Kit-placed 1:1 IS a peer session: the
        // flag is set on `initiateCall`'s `sessionSettings` (`CallInitiationUtils`
        // `sessionSettingsFor`), where the prepare actually happens, for exactly the reason
        // `sessionType` has to be set there too — this `connect()` short-circuits on that
        // prepared session and discards whatever settings it is handed, so adding the flag here
        // would look correct and do nothing. That is the Android position: `setPeerCall(true)`
        // on the caller's prepare, `setPeerCall(callWorkFlow == CallWorkFlow.DEFAULT)` on its
        // ongoing-call join.
        //
        // What the flag changes on this screen: it arms the core teardown's
        // `isPeerCall && !forceLeave -> endConference()` branch, so `releasePreparedSession`
        // below — on a cancel, a failure, a ring timeout — ends the ROOM rather than just leaving
        // it. That is the point of it: once the callee's device has pre-joined, ending the room
        // is what stops its ring (1.4-3.5s on device, against 28-38s unflagged). It also means
        // the release is no longer a purely local act, which is why the answered path must never
        // reach it: on an answer this screen hands over WITHOUT releasing and
        // CometChatOngoingCall promotes the prepared session (see onRemoteAnswered and
        // `preparedSessionCanBePromoted`). If a promote were ever refused and the fallback
        // `releasePreparedSessionForJoin` ran on the caller, that release would now end the room
        // the callee just joined.
        //
        // For an app that reaches this screen WITHOUT going through `initiateCall`, this call
        // really is the prepare, and that session stays unflagged — a known difference, and the
        // reason a custom flow should place its calls with `CallInitiationUtils.initiateCall`.
        .connect(sessionId, { sessionType: sessionTypeForCallType(resolveCallType(call)) })
        .then((session: any) => {
          // A prepare that settled anything other than `prepared` (cancelled by a later
          // connect, or superseded by a join) is NOT ours to release any more: the SDK has
          // already moved its one session object on, and leaveSession() would then tear down
          // whatever took its place.
          if (session?.prepareStatus && session.prepareStatus !== "prepared") {
            preparedSessionId.current = undefined;
          }
        })
        .catch((e: any) => {
          preparedSessionId.current = undefined;
          // The expected failures here are environmental, not bugs, and all of them cost only
          // the "Ringing..." text: ERROR_USER_NOT_LOGGED_IN when the app never logs the CALLS
          // SDK in (CometChatCalls.login() / loginWithAuthToken() — the UI Kit's init only
          // calls CometChatCalls.init(), and the Chat SDK login does not log the Calls SDK
          // in), SESSION_ALREADY_ACTIVE while this device is already in a call, and
          // BAD_RESPONSE against a backend that does not support the pre-join yet.
          console.log(
            '[CometChatOutgoingCall] no signalling join for this call, staying on "Calling...":',
            e?.errorCode ?? e?.name ?? e
          );
        });
    } catch (e) {
      // connect() is reached through an untyped package handle; a synchronous throw from it
      // must never break the call screen.
      preparedSessionId.current = undefined;
      console.log("[CometChatOutgoingCall] signalling join unavailable", e);
    }
  };

  /**
   * Give up the signalling session this screen joined, once its ring is over.
   *
   * NOTHING ELSE DOES, and that is not a tidiness point — it is RN-BUG-15, which cost a P1.
   * A prepared session nobody joined is not torn down by the Calls SDK until `prepareTimeout`
   * (five minutes by default), and `getActiveSession()` keeps reporting it for the whole of
   * that window. Every busy gate that reads it — the push SDK's voip pre-join among them —
   * then sees "already on a call" and skips its own join for every call arriving in those five
   * minutes. It shows up as the feature working on one call and silently not on the next.
   *
   * So this is called from EVERY exit: the callee rejecting, this user hanging up, the call
   * failing, and the unmount that covers the rest (a cancel, a ring timeout, navigating away).
   * Do not delete any one of those calls because another "already handles it" — in each case
   * only one of them actually fires. The local hang-up in particular does NOT unmount this
   * screen by itself: the parent removes it only once its own rejectCall resolves.
   *
   * Two guards, and both matter:
   * - it releases only the session THIS screen joined, never one that arrived later;
   * - it releases ONLY a session that is still merely `preparing` / `prepared`.
   *   `getActiveSession()` is the SDK's one session object and reports a live call exactly as
   *   it reports a signalling-only prepare, so releasing on anything else hangs up the call the
   *   user is on — the RN-BUG-19 trap, and the same guard Android's RingHooks.onRingStopped
   *   makes. The state is read with `getSessionState()`, which is the session object's own
   *   documented accessor ('idle' | 'preparing' | 'prepared' | 'joining' | 'joined');
   *   `isSessionJoined()` reads like the natural check but does NOT exist on CallSession in
   *   calls-sdk-react-native 5.1.0-alpha.1 — it is a module-level function, so calling it
   *   through the session optionally yields `undefined` and silently waves a live call through.
   *   The test is therefore positive ("is it still only prepared?"), never negative: an
   *   unreadable state leaves the session alone and costs at worst a late teardown by
   *   prepareTimeout, where getting it wrong drops a call in progress.
   *
   * The ANSWERED path is deliberately absent: see the hand-over note in onOutgoingCallAccepted.
   */
  const releasePreparedSession = (why: string) => {
    const sessionId = preparedSessionId.current;
    if (!sessionId) return;
    // Idempotent: several of those exit paths can fire for the same call.
    preparedSessionId.current = undefined;
    const calls = CometChatCalls as any;
    try {
      const active = calls?.getActiveSession?.();
      // Already gone: the prepare timed out, the backend destroyed the room, or the SDK
      // discarded it in favour of a join of its own.
      if (!active) return;
      if (active.sessionId && active.sessionId !== sessionId) return;
      const state = active.getSessionState?.();
      if (state !== "preparing" && state !== "prepared") return;
      if (typeof calls.leaveSession === "function") calls.leaveSession();
      else if (typeof calls.endSession === "function") calls.endSession();
      console.log(`[CometChatOutgoingCall] released the signalling session ${sessionId} (${why})`);
    } catch (e) {
      // Not fatal: prepareTimeout still reaps it, just slowly. Worth a line, because until
      // then this device looks busy to itself.
      console.log("[CometChatOutgoingCall] could not release the signalling session", e);
    }
  };

  /**
   * Disarm the ring deadline.
   *
   * Called from every exit, exactly like releasePreparedSession and for the same reason: only
   * one of those paths actually fires for any given call, and a deadline left armed after the
   * call is over would later end a call that has nothing to do with it — the callee answered
   * at 44 seconds and gets hung up on at 45.
   *
   * Everything else that watches the ring goes with it, for the same reason: the status poll, and
   * the registration CometChatUIKit.logout() reads. And it marks the ring settled, so a status
   * read still in flight does nothing when it lands.
   */
  const clearRingDeadline = () => {
    ringSettled.current = true;
    stopWatchingRing();
  };

  /**
   * Stop the deadline, the status poll and (unless `keepLogoutSlot`) the logout registration,
   * without settling the ring.
   */
  const stopWatchingRing = (keepLogoutSlot = false) => {
    if (ringDeadline.current !== undefined) {
      clearTimeout(ringDeadline.current);
      ringDeadline.current = undefined;
    }
    if (statusPoll.current !== undefined) {
      clearInterval(statusPoll.current);
      statusPoll.current = undefined;
    }
    if (keepLogoutSlot) return;
    unregisterRing.current?.();
    unregisterRing.current = undefined;
  };

  /**
   * The ring ended in a way the server already recorded — read from the call's status, or the
   * plain decline a room close has always meant: end this screen the way a remote decline does,
   * and send NOTHING (an `endCall` would overwrite what the server already knows).
   *
   * `rejected`, `busy` and `cancelled` close it through `ccCallRejected`, as a decline always has;
   * `unanswered` and `ended` through `ccCallEnded`, as the ring deadline does. The call's status is
   * set first, so the conversation row and the listeners read how it really ended.
   */
  const endAsRingOver = (status: string) => {
    clearRingDeadline();
    CometChatSoundManager.pause();
    ongoingCall.current = undefined;
    callSessionId.current = undefined;
    // Before the release: releasing a peer session ends the room, and the room close that comes
    // back must find this ring already over.
    isCallEnded.current = true;
    // The ring is over and this screen is about to go: give the session up now rather
    // than wait for an unmount that depends on the parent reacting (see
    // releasePreparedSession).
    releasePreparedSession(`the call is ${status}`);
    setCallConnected(false);

    const statusConstant: Record<string, string> = {
      rejected: CometChat.CALL_STATUS.REJECTED,
      busy: CometChat.CALL_STATUS.BUSY,
      cancelled: CometChat.CALL_STATUS.CANCELLED,
      unanswered: CometChat.CALL_STATUS.UNANSWERED,
      ended: CometChat.CALL_STATUS.ENDED,
    };
    try {
      (call as CometChat.Call)?.setStatus?.(statusConstant[status] ?? CometChat.CALL_STATUS.REJECTED);
    } catch (e) {
      // A meeting, or a custom call object. The status is cosmetic here.
    }
    const endedByTimeout = status === "unanswered" || status === "ended";
    CometChatUIEventHandler.emitCallEvent(
      endedByTimeout ? CallUIEvents.ccCallEnded : CallUIEvents.ccCallRejected,
      { call }
    );
  };

  /**
   * One tick of the call-status poll: read the call's status, and end the ring if it says nobody
   * will answer.
   *
   * This is the only way the caller learns of a decline that happens before the callee's pre-join
   * finishes: the callee's device was never in the room, so there is no room close and no event
   * at all (see onRemoteEnded). One read at a time: a tick skips while the last read is still out.
   *
   * `ongoing` is deliberately IGNORED. The answer already has its own path — the callee joining the
   * session (onParticipantJoined → onRemoteAnswered), which hands over to CometChatOngoingCall —
   * and a second trigger for the same hand-over buys nothing but a race with it.
   */
  const pollCallStatus = () => {
    if (statusReadInFlight.current || ringSettled.current || roomCloseReading.current) return;
    const read = readCallStatus(resolveSessionId(call));
    if (!read) return;
    statusReadInFlight.current = true;
    void read.then((status) => {
      statusReadInFlight.current = false;
      if (ringSettled.current || roomCloseReading.current) return;
      if (isCallEnded.current || isCallConnectedRef.current) return;
      if (status && RING_OVER_STATUSES.has(status)) {
        console.log(`[CometChatOutgoingCall] the call's status is ${status}; ending the ring`);
        endAsRingOver(status);
      }
    });
  };

  /**
   * End the ring as `cancelled` because the user is logging out — what
   * `CometChatUIKit.logout()` runs, through `endCallsBeforeLogout`, BEFORE the Chat SDK's logout
   * revokes the auth token the cancel needs.
   *
   * The same as this user's own cancel, except that it does NOT go through
   * `onEndCallButtonPressed`: the parent's cancel would send a second `endCall` racing this one,
   * and the logout needs to wait for THIS one. `ccCallRejected` closes the screen exactly as the
   * parent's cancel does.
   */
  const endForLogout = (): Promise<unknown> => {
    // A room close is reading the status: let it decide as it would have, and wait for whatever it
    // sends. Cancelling here instead would PUT `cancelled` over a decline that is already in flight.
    if (roomCloseReading.current && roomCloseDecision.current) return roomCloseDecision.current;
    if (ringSettled.current || isCallEnded.current || isCallConnectedRef.current) {
      return Promise.resolve();
    }
    const sessionId = resolveSessionId(call);
    clearRingDeadline();
    CometChatSoundManager.pause();
    try {
      (call as CometChat.Call)?.setStatus?.(CometChat.CALL_STATUS.CANCELLED);
    } catch (e) {
      // Not a Call model. Nothing local depends on the status.
    }
    isCallEnded.current = true;
    // The release is `CallInitiationUtils.endCall`'s job here, as in giveUpOnUnansweredCall: it
    // gives the prepared session up and waits until `endCall` will really send its PUT.
    preparedSessionId.current = undefined;
    CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallRejected, { call });
    if (!sessionId) return Promise.resolve();
    return CallInitiationUtils.endCall(sessionId, "cancelled").then((result) => {
      if (result?.error) {
        console.log("[CometChatOutgoingCall] endCall(cancelled) for logout failed", result.error);
      }
    });
  };

  /**
   * The ring ran out: end the call as `unanswered`.
   *
   * This is the piece the Chat SDK used to provide and `CometChatCalls` does not (see
   * RING_TIMEOUT_MS). `endCall(sessionId, 'unanswered')` is what writes the missed-call
   * message and tells the callee's devices to stop ringing; without it an unanswered call
   * rings forever and leaves no record of itself.
   *
   * Local first, network second, for the same reason as endCallIfRequired (RN-BUG-22): the
   * screen is dismissed through ccCallEnded regardless of what the request does, because a
   * failed request must not be able to strand the user on a dead call view.
   */
  const giveUpOnUnansweredCall = (): Promise<unknown> => {
    ringDeadline.current = undefined;
    if (isCallEnded.current) return Promise.resolve();
    // The rest of the ring's watchers (the status poll, the logout registration) go too.
    clearRingDeadline();

    const sessionId = resolveSessionId(call);

    CometChatSoundManager.pause();
    (call as CometChat.Call).setStatus?.(CometChat.CALL_STATUS.UNANSWERED);
    CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallEnded, { call });
    isCallEnded.current = true;

    const calls = CometChatCalls as any;
    if (!sessionId || typeof calls?.endCall !== "function") {
      // A pre-5.1 Calls SDK, or no session to name. Nothing to end remotely: the UI is
      // already dismissed through the ccCallEnded above, and the backend reaps the call at its
      // own auto-end deadline (Call Flow Revamp §3.5). Wave 1 said the Chat SDK's ring timeout
      // covered this, which was true only for a call its deprecated CometChat.initiateCall
      // fallback had placed — there is no such call any more. The signalling session this
      // screen joined is still ours to give back, though.
      releasePreparedSession("the call went unanswered");
      return Promise.resolve();
    }

    // The release is `CallInitiationUtils.endCall`'s job now, not this screen's: it gives the
    // prepared session up, WAITS until `endCall`'s guard stops matching, and only then sends
    // `endCall`. A bare `endCall` here found this screen's prepared session and took its no-PUT
    // fast path, so "unanswered" never reached the server — no missed-call record, and the
    // callee's devices told only by the room teardown.
    //
    // So this screen gives up its CLAIM on the session instead of releasing it. Otherwise the
    // unmount release that the ccCallEnded above triggers would run leaveSession() on a session
    // the helper is mid-teardown on, or on whatever has taken its place by then (RN-BUG-19). The
    // helper releases only a session that is still this call's and still merely prepared, which
    // is the same guard releasePreparedSession applies.
    preparedSessionId.current = undefined;

    // Never rejects; the failure comes back as `error`. Not awaited: the screen is already gone.
    // `endRingingCall` logs which path ran (`[CometChatCalls-kit] endRingingCall …`).
    const pending = CallInitiationUtils.endCall(sessionId, "unanswered").then((result) => {
      if (result?.error) {
        console.log("[CometChatOutgoingCall] endCall(unanswered) failed", result.error);
      }
    });
    // Until that PUT settles, CometChatUIKit.logout() must wait for it: it can take up to
    // END_CALL_RELEASE_SETTLE_MS to go out, and after the Chat SDK's logout it would go out on a
    // revoked token. Its own registration, not `unregisterRing`, so the unmount does not drop it.
    const unregisterPending = setRingingOutgoingCall({ sessionId, endForLogout: () => pending });
    void pending.then(unregisterPending);
    return pending;
  };

  /**
   * The callee answered: hand over to the ongoing call screen.
   *
   * Body unchanged from the `onOutgoingCallAccepted` handler this replaces, including every
   * reason it does what it does — only the event that triggers it is different.
   */
  const onRemoteAnswered = () => {
    CometChatSoundManager.pause();
    // Answered, so there is no deadline any more. This is the clear that matters most:
    // leaving it armed would end the call the user is now on.
    clearRingDeadline();
    ongoingCall.current = call;
    // The session id comes from the call this screen is already showing rather than from the
    // event: the old `onOutgoingCallAccepted` carried the server's accepted `Call` and the
    // participant payload is `{ pid, name, uid, avatar }`, which names the PERSON, not the
    // call. It is the same session either way — this screen is signalling-joined to it.
    callSessionId.current = resolveSessionId(call);
    // DELIBERATELY NO RELEASE HERE. The hand-over is the SDK's own, and doing it
    // ourselves would break it: CometChatOngoingCall mints a FRESH call token (every
    // generateToken() mints a new one for the same session) and mounts
    // CometChatCalls.Component with it, and that mount awaits `discardForeignPrepare()`
    // — a SILENT teardown of any prepared session that is not the one it is joining —
    // before it joins, then performs a normal direct join. Calling leaveSession() here
    // instead would mark this session `cancelled`, and a cancelled session REFUSES to
    // join (CANCEL_CONNECT_DESIGN D5): were the mount ever to resolve to the same
    // session, the call would fail to connect at all. The unmount release is the net for
    // the one case where that mount never happens (a token generation failure).
    setCallConnected(true);
  };

  /**
   * The call ended while it was still ringing — the callee declined it, or the backend ended it.
   *
   * ## This is NOT an equivalent replacement for `onOutgoingCallRejected`, and that is not fixable here
   *
   * The deprecated Chat SDK `CallListener` told the caller the instant the callee declined,
   * because a decline was a call message delivered over the chat websocket. In the Calls SDK
   * 5.1 flow there is no such message and, on the caller's device, no event that carries it:
   *
   * - The VoIP push package's `onRingEnded` / `onCallEnded` are raised from the package's own
   *   NATIVE ring. The caller's device is not ringing, so neither ever fires for an outgoing
   *   call — subscribing to them here would be dead code, which is why this does not.
   * - On the Calls SDK session bus, a decline is the callee LEAVING its signalling-only
   *   session (Call Flow Revamp §3.6: "User B simply leaves"). The SDK swallows that: in
   *   `onUserLeft`, `removePreparedRemote()` short-circuits before `removeParticipant()`, and
   *   `removeParticipant` is the only thing that publishes `onParticipantLeft`. So a PREPARED
   *   remote's departure is published to nobody (calls-sdk-react-native 5.1.0-alpha.2).
   * - `onConnectionClosed` is the backend destroying the room, which is what this subscribes
   *   to. It is device-proven to reach a prepared-only client (12 Oct 2026, a second device of
   *   a multi-device uid saw it the moment the call was answered elsewhere), but WHETHER THE
   *   BACKEND CLOSES THE ROOM PROMPTLY ON A DECLINE IS UNVERIFIED. It certainly does at the
   *   auto-end timeout of §3.5.
   *
   * So the honest position is: this fires when the backend says the call is over, and if that
   * is late or never, the 45-second ring deadline (RING_TIMEOUT_MS) ends the call as
   * `unanswered`. A declined call therefore risks ringing on for up to 45 seconds instead of
   * stopping at once. No screen is ever stuck — which was the actual P1 (RN-BUG-22) — but the
   * promptness is a real regression against the deprecated listener, and closing it needs
   * either a caller-addressed push or an SDK event for a prepared remote leaving.
   *
   * `ccCallRejected` is what dismisses the parent's outgoing-call screen. That matters: this
   * component owns no visibility of its own, and `CometChatCallButtons` / `CometChatCallLogs`
   * both already clear `showOutgoingCallScreen` on `ccCallRejected`. It used to be their own
   * `onOutgoingCallRejected` listeners that did it; routing it through the Kit event they
   * already handle is what let those listeners be deleted rather than replaced.
   */
  const onRemoteEnded = () => {
    if (isCallEnded.current) return;
    // Only while RINGING. Once the call is connected the same events mean the other party hung
    // up a live call, which endCallIfRequired owns (it is reached through the ongoing call
    // listener's onUserLeft) — and running this then would emit a rejection for a call that
    // was answered.
    if (isCallConnectedRef.current) return;
    // onConnectionClosed and onParticipantLeft can both land for one close; the first decides.
    if (ringSettled.current || roomCloseReading.current) return;

    // Measured NOW, before the status read: a slow read must not carry an early close into the
    // late window below.
    const ringElapsedMs =
      ringStartedAt.current !== undefined ? Date.now() - ringStartedAt.current : undefined;

    const decide = (status: string | null): Promise<unknown> | void => {
      roomCloseReading.current = false;
      // Settled while the read was out: this user cancelled, the callee answered, a logout.
      if (ringSettled.current || isCallEnded.current || isCallConnectedRef.current) return;

      // The callee ACCEPTED: the room close is its pre-join being discarded on the way to joining
      // with media, not a decline. Hand over, exactly as onParticipantJoined would have — it never
      // will now, because the close took this screen's signalling session (and its bus) with it.
      // Re-arming the deadline and poll instead would ring on until the deadline ended the
      // accepted call as unanswered: the poll deliberately ignores `ongoing`. Never end it, never
      // report it rejected.
      if (status === "ongoing") {
        console.log("[CometChatOutgoingCall] room closed; the call's status is ongoing — handing over");
        onRemoteAnswered();
        return;
      }

      // The server already recorded how the ring ended (the callee's `rejected`, `busy`, ...):
      // mirror it and send nothing — even in the last few seconds, where the clock alone would
      // have called it unanswered.
      if (status && RING_OVER_STATUSES.has(status)) {
        console.log(`[CometChatOutgoingCall] room closed; the call's status is ${status}`);
        endAsRingOver(status);
        return;
      }

      // `initiated`, or no status to read: exactly what a room close has always meant.
      //
      // A room close this late in the ring is the CALLEE's ring deadline, not a decline: its
      // deadline is anchored to the server's initiatedAt and fires before ours does (see
      // CALLEE_DEADLINE_LEAD_MS). End it as unanswered — which also sends the caller's own
      // `endCall(unanswered)`, the only writer of that status when the callee is a native device.
      //
      // Deliberately NOT "always send unanswered" (the web kit's choice): an RN callee leaves the
      // room before its own `rejected` PUT lands, so an early close still reading `initiated` is
      // most likely a decline in flight, and an `unanswered` from here would overwrite it.
      if (
        ringElapsedMs !== undefined &&
        ringElapsedMs >= RING_TIMEOUT_MS - CALLEE_DEADLINE_LEAD_MS
      ) {
        console.log(
          `[CometChatOutgoingCall] room closed ${ringElapsedMs}ms into the ring — treating as unanswered (callee timeout)`
        );
        return giveUpOnUnansweredCall();
      }

      endAsRingOver("rejected");
    };

    const read = readCallStatus(resolveSessionId(call), ROOM_CLOSE_STATUS_READ_TIMEOUT_MS);
    // No way to read it at all (no logged-in Calls user, an older SDK): decide at once, as before.
    if (!read) {
      decide(null);
      return;
    }
    // The room is gone: stop the deadline and the poll so neither races this read (a deadline
    // firing mid-read would send `unanswered` for a call whose status says declined). The read
    // is bounded, so the screen never hangs on it. The logout registration STAYS: a logout during
    // the read must wait for what it decides (see endForLogout), not log out under it.
    roomCloseReading.current = true;
    stopWatchingRing(true);
    roomCloseDecision.current = read.then(decide);
  };

  // Written from an effect rather than during render, so it tracks the COMMITTED state: a ref
  // written while rendering is not a committed fact, and the handlers that read it run outside
  // render.
  useEffect(() => {
    isCallConnectedRef.current = isCallConnected;
  }, [isCallConnected]);

  // Set up listeners, call settings, and sound for the outgoing call.
  useEffect(() => {
    // A fresh ring for every run of this effect. Under StrictMode, and on a Fast Refresh, React
    // runs the cleanup below (which settles the ring) and then this effect again on the same
    // refs: without this the re-run armed a poll, a room close and a logout slot that all bailed
    // on `ringSettled` and did nothing.
    ringSettled.current = false;
    roomCloseReading.current = false;
    roomCloseDecision.current = undefined;
    statusReadInFlight.current = false;
    // A call that is already ongoing, and a meeting, never ring: this screen hands straight
    // over to CometChatOngoingCall, so there is no ring window to join for and nothing for the
    // signalling join below to do.
    const startsConnected = !!(
      call &&
      (call["status"] === "ongoing" ||
        (call.getCategory() === (CometChat.CATEGORY_CUSTOM as CometChat.MessageCategory) &&
          call.getType() === MessageTypeConstants.meeting))
    );

    if (startsConnected) {
      ongoingCall.current = call;
      if (call.getType() == MessageTypeConstants.meeting) {
        callSessionId.current = (
          (call as CometChat.CustomMessage).getCustomData() as any
        )?.sessionId;
      }
      if (call.getCategory() === MessageCategoryConstants.call) {
        callSessionId.current = call["sessionId"];
      }
      setCallConnected(true);
    }

    if (!disableSoundForCalls && call?.getType() !== MessageTypeConstants.meeting) {
      if (customSoundForCalls) {
        CometChatSoundManager.play("outgoingCall", customSoundForCalls);
      } else {
        CometChatSoundManager.play("outgoingCall");
      }
    }

    // "Ringing...", the moment one of the callee's devices joins this call's signalling
    // session. The subscription comes FIRST and the join right after it, because the event can
    // be raised from inside the join: a callee that was woken by push has usually prepared
    // before we get here, so it is already in the conference when we arrive and the SDK
    // announces it to us as we join.
    //
    // The payload is the participant — { pid, name, uid, avatar } — and it is raised for
    // REMOTES only; a local prepare is never announced back to itself. `isLocal` is checked
    // anyway because this bus is not part of the SDK's supported surface and may grow a local
    // echo.
    //
    // addEventListener is called optionally and inside a try for the same reason: a missing or
    // changed bus must leave the old "Calling..." text, never break the call screen.
    const sessionSubscriptions: Array<() => void> = [];
    /** Subscribe to one session-bus event, tolerating a bus that is missing or has changed. */
    const onSessionEvent = (event: string, handler: (payload?: any) => void) => {
      try {
        const off = (CometChatCalls as any)?.addEventListener?.(event, handler);
        if (typeof off === "function") sessionSubscriptions.push(off);
      } catch {
        // Older Calls SDK, or the bus is gone. Each subscription below says what that costs.
      }
    };

    if (!startsConnected) {
      onSessionEvent(
        "onParticipantConnected",
        (participant?: { uid?: string; isLocal?: boolean }) => {
          if (participant?.isLocal) return;
          setRemoteRinging(true);
        }
      );

      // THE CALLEE ANSWERED. This replaces the Chat SDK `CallListener`'s
      // `onOutgoingCallAccepted`, and the event is not an obvious choice, so: the callee's
      // device is in this session as a PREPARED remote while it rings (that is what
      // onParticipantConnected above announced). Answering promotes it to joined — either by
      // its `joinState` property changing, or by it discarding its prepare and re-joining
      // directly with a fresh call token, which is what CometChatOngoingCall's
      // generateToken() mount does. Both routes reach the Calls SDK's `addJoinedRemote`, which
      // puts the callee in the participant store, and the store publishes
      // `onParticipantJoined` with the FORCE flag while our own session is merely prepared —
      // which it is, since this screen only ever makes a signalling join (see
      // connectForRinging). Without that force flag the public bus is silent on a prepared
      // client and this would receive nothing.
      //
      // Read off calls-sdk-react-native 5.1.0-alpha.2 (`onParticipantPropertyChanged` ->
      // `addJoinedRemote` -> the `participants.filter(p => p.uid)` store subscription ->
      // `sendParticipantEvent(onParticipantJoined, pid, { forceEmit: shouldForceRosterEvent() })`).
      // NOT device-proven, and an alpha.1 probe found roster events not reaching a ring-only
      // device at all — the code above is what changed. The 45-second ring deadline is the
      // backstop if it does not arrive: the screen ends the call rather than ringing forever.
      onSessionEvent("onParticipantJoined", (participant?: { uid?: string; isLocal?: boolean }) => {
        if (participant?.isLocal) return;
        if (isCallEnded.current) return;
        onRemoteAnswered();
      });

      // THE CALL IS OVER WITHOUT BEING ANSWERED — the callee declined, or the backend ended it.
      //
      // This replaces `onOutgoingCallRejected`, and it is NOT an equivalent replacement. See
      // onRemoteEnded for what is lost and why there is nothing better to use.
      onSessionEvent("onConnectionClosed", () => {
        onRemoteEnded();
      });
      // A remote LEAVING only reaches us for one that was in the call with media; a prepared
      // remote's departure is swallowed by the SDK (`onUserLeft` -> `removePreparedRemote`
      // short-circuits before `removeParticipant`, which is what publishes this). So this
      // covers the callee hanging up just after answering, not declining.
      onSessionEvent("onParticipantLeft", (participant?: { isLocal?: boolean }) => {
        if (participant?.isLocal) return;
        onRemoteEnded();
      });

      // The join that makes the subscriptions above capable of receiving anything.
      connectForRinging(resolveSessionId(call));

      // Arm the ring deadline. Only for a default call: a meeting has no callee to answer it
      // and no `endCall` to end it, and startsConnected already covers the meeting case
      // anyway — this is the belt to that braces.
      if (call && checkIfDefaultCall(call)) {
        ringStartedAt.current = Date.now();
        ringDeadline.current = setTimeout(giveUpOnUnansweredCall, RING_TIMEOUT_MS);

        // Read the call's status while it rings: the only way a decline before the callee's
        // pre-join reaches this device (see pollCallStatus). Stopped with the deadline, on every
        // exit, by clearRingDeadline.
        statusPoll.current = setInterval(pollCallStatus, CALL_STATUS_POLL_MS);

        // Let CometChatUIKit.logout() cancel this ring before the Chat SDK's logout revokes the
        // token (see endForLogout). Unregistered with the deadline, on every exit.
        const ringingSessionId = resolveSessionId(call);
        if (ringingSessionId) {
          unregisterRing.current = setRingingOutgoingCall({
            sessionId: ringingSessionId,
            endForLogout,
          });
        }
      }
    }

    // Listen for call failure events.
    CometChatUIEventHandler.addCallListener(listenerId, {
      ccCallFailed: (error: CometChat.CometChatException) => {
        // Stops the watchers WITHOUT settling the ring: a failure does not close this screen, so
        // the room close that follows must still reach onRemoteEnded and close it.
        stopWatchingRing();
        releasePreparedSession("the call failed");
        setCallConnected(false);
        onError && onError(error);
      },
    });

    // Create an ongoing call listener to manage call events.
    callListener.current = new CometChatCalls.OngoingCallListener({
      onCallEnded: () => {
        // A GROUP / MEETING call does not end because the others left. The SDK maps an empty
        // roster onto this callback — 1:1 semantics — and acting on it tore the initiator's own
        // group session down 34ms after the last remote left. `callEndedIsRealEnding` tells the
        // two senses of this callback apart; 1:1 is unaffected.
        if (
          !callEndedIsRealEnding((CometChatCalls as any)?.getActiveSession?.(), {
            isOneToOne: call?.getReceiverType?.() === CometChat.RECEIVER_TYPE.USER,
          })
        ) {
          console.log(
            "[CometChatOutgoingCall] onCallEnded ignored: a group call whose session is still joined"
          );
          return;
        }
        CometChatCalls.endSession();
        if (checkIfDefaultCall(call)) {
          // `CometChat.clearActiveCall()` was here and is gone, not replaced. Nothing in this
          // flow sets a Chat SDK active call for it to clear: the call lives in the Calls SDK's
          // one session, which `endSession()` above has just torn down.
          setCallConnected(false);
          call.setStatus("ended");
          if (!isCallEnded.current) {
            CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallEnded, { call });
          }
          isCallEnded.current = true;
        }
      },
      onCallEndButtonPressed: () => {
        if (!checkIfDefaultCall(call)) {
          setCallConnected(false);
          call.setStatus("ended");
          if (!isCallEnded.current) {
            CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallEnded, { call });
          }
          isCallEnded.current = true;
        } else {
          endCallIfRequired();
        }
      },
      onUserJoined: (user: CometChat.User) => {
        console.log("user joined:", user);
      },
      onUserLeft: (user: CometChat.User) => {
        endCallIfRequired();
      },
      onError: (error: CometChat.CometChatException) => {
        CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallFailed, { error });
      },
    });

    // Determine call type (audio or meeting) and initialize call settings. Read through the one
    // resolver, so the pre-join above and these settings cannot disagree about the same call.
    const callType = resolveCallType(call);

    const settingsBuilder =
      callSettingsBuilder?.setCallEventListener(callListener.current) ??
      new CometChatCalls.CallSettingsBuilder()
        .enableDefaultLayout(true)
        .setCallEventListener(callListener.current);

    // AUDIO-ONLY IS APPLIED TO BOTH BRANCHES. It used to sit on the end of the `??`'s right-hand
    // side only, so an integrator who supplied their own `callSettingsBuilder` silently lost it
    // and every audio call of theirs rendered as video. Nothing on the Kit's own path supplies
    // one — `CometChatCallButtons` forwards a builder only if the integrator passed it — so this
    // was a bug waiting for an integrator rather than one being seen. The call's type is the
    // truth here, which is why it is applied over whatever the supplied builder already said.
    callSettings.current =
      typeof settingsBuilder?.setIsAudioOnlyCall === "function"
        ? settingsBuilder.setIsAudioOnlyCall(callType === "audio")
        : settingsBuilder;

    // Cleanup on unmount.
    return () => {
      if (!disableSoundForCalls) {
        CometChatSoundManager.pause();
      }
      // A timer that outlives the screen that armed it fires into a dead closure and ends a
      // call this component no longer has anything to do with.
      clearRingDeadline();
      // Leaving these attached would leak a listener per call, and the NEXT outgoing screen
      // would open already saying "Ringing..." — or hand over to an ongoing call screen for a
      // call that is not on this screen at all.
      sessionSubscriptions.forEach((off) => {
        try {
          off();
        } catch {
          // already gone
        }
      });
      // The catch-all exit. This is the only hook that fires for a cancel (the parent unmounts
      // this screen once its own rejectCall resolves), for a ring timeout, and for navigating
      // away — and it is guarded so that unmounting DURING a live call cannot hang it up. See
      // releasePreparedSession for why leaving it to prepareTimeout is not an option.
      releasePreparedSession("the outgoing call screen closed");
      CometChatUIEventHandler.removeCallListener(listenerId);
    };
  }, []);

  /**
   * Handles closing the modal (via hardware back button on Android or a custom button).
   * This is where you can call onEndCallButtonPressed or do any other cleanup.
   */
  const handleModalClose = () => {
    // The user is ending the call themselves, so there is nothing left to time out.
    clearRingDeadline();
    // Hanging up is a local action, so the signalling session goes NOW. This path does not
    // reliably unmount the screen: the parent removes it only when its own rejectCall
    // resolves, so a network failure there would otherwise leave the session held for the full
    // prepareTimeout (see releasePreparedSession).
    releasePreparedSession("this user cancelled the call");
    if (onEndCallButtonPressed) {
      onEndCallButtonPressed(call as CometChat.Call);
    }
    // Hide the modal – onDismiss fires after the animation completes
    setModalVisible(false);
  };

  const callReceiverName = stripBidiControls(call?.getReceiver?.().getName?.()) || "Unknown";

  return (
    <LayoutDirectionContext.Provider value={direction}>
    <Modal
      transparent
      animationType='fade'
      visible={isModalVisible}
      onRequestClose={handleModalClose}
    >
      {/* The connected call handles its own safe area. Rendered outside the SafeAreaView below
          so it gets the same geometry as an accepted incoming call: the Calls SDK keeps the size
          of the first call in the session, so both directions must lay out the same way. */}
      {isCallConnected ? (
        <CometChatOngoingCall
          sessionID={callSessionId.current!}
          callSettingsBuilder={callSettings.current!}
        />
      ) : (
        <SafeAreaView style={[{ flex: 1 }, directionStyle(direction)]}>
          <View style={outgoingCallStyle.containerStyle}>
            {TitleView ? (
              TitleView(call)
            ) : (
              <Text style={outgoingCallStyle.titleTextStyle}>{callReceiverName}</Text>
            )}
            {SubtitleView ? (
              SubtitleView(call)
            ) : (
              <Text style={outgoingCallStyle.subtitleTextStyle}>
                {t(isRemoteRinging ? "RINGING" : "CALLING")}
              </Text>
            )}
            {AvatarView ? (
              AvatarView(call)
            ) : (
              <CometChatAvatar
                name={callReceiverName}
                image={{
                  uri:
                    call?.getReceiverType?.() === "user"
                      ? (call?.getReceiver?.() as CometChat.User)?.getAvatar()
                      : (call?.getReceiver?.() as CometChat.Group)?.getIcon(),
                }}
                style={outgoingCallStyle.avatarStyle}
              />
            )}
            {EndCallView ? (
              EndCallView(call)
            ) : (
              <TouchableOpacity
                style={outgoingCallStyle.endCallButtonStyle}
                onPress={handleModalClose}
              >
                <Icon
                  name='call-end-fill'
                  size={32}
                  height={outgoingCallStyle.endCallIconStyle.height}
                  width={outgoingCallStyle.endCallIconStyle.width}
                  color={outgoingCallStyle.endCallIconStyle.tintColor}
                  imageStyle={outgoingCallStyle.endCallIconStyle}
                />
              </TouchableOpacity>
            )}
          </View>
        </SafeAreaView>
      )}
    </Modal>
    </LayoutDirectionContext.Provider>
  );
};
