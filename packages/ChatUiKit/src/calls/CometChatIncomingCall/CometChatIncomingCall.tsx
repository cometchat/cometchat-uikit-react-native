let __listenerIdCounter = 0;
import { CometChat } from "@cometchat/chat-sdk-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Text, TouchableOpacity, View, StyleSheet } from "react-native";
import { CometChatAvatar, CometChatSoundManager } from "../../shared";
import {
  CallTypeConstants,
  MessageCategoryConstants,
  MessageTypeConstants,
} from "../../shared/constants/UIKitConstants";
import { CometChatUIEventHandler } from "../../shared/events/CometChatUIEventHandler/CometChatUIEventHandler";
import { CallUIEvents } from "../CallEvents";
import { CallingPackage } from "../CallingPackage";
import { PushPackage } from "../PushPackage";
import { callEndedIsRealEnding } from "../PreparedSession";
import {
  callStatusFromEndEvent,
  ringEndClosesIncomingCall,
  PNCallInfoLike,
  PNCallLifecycleEventLike,
} from "../PNCallInfo";
import { CometChatOngoingCall } from "../CometChatOngoingCall";
import { Icon } from "../../shared/icons/Icon";
import { useTheme } from "../../theme";
import { IncomingCallStyle } from "./style";
import { deepMerge } from "../../shared/helper/helperFunctions";
import { DeepPartial } from "../../shared/helper/types";
import { JSX } from "react";
import { useCometChatTranslation } from "../../shared/resources/CometChatLocalizeNew";
import { SafeAreaView } from "react-native-safe-area-context";
import { LayoutDirectionContext, directionStyle, useComponentLayoutDirection } from "../../shared/helper/layoutDirection";
import { stripBidiControls } from "../../shared/helper/textDirection";

const listnerID = "CALL_LISTENER_" + Date.now() + "_" + (++__listenerIdCounter);
const CometChatCalls = CallingPackage.CometChatCalls;

/**
 * Props for the CometChatIncomingCall component.
 *
 * @interface CometChatIncomingCallInterface
 */
export interface CometChatIncomingCallInterface {
  /** Lays this component out `"ltr"` or `"rtl"`, overriding the kit's global `layoutDirection`. Not set = inherit. */
  layoutDirection?: "ltr" | "rtl";
  /** The incoming call object, which can be a Call or a CustomMessage */
  call: CometChat.Call | CometChat.CustomMessage | any;
  /** Custom view for the entire call item */
  ItemView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /** Custom view for the title section of the call item */
  TitleView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /** Custom view for the subtitle section of the call item */
  SubtitleView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /** Custom view for the leading section of the call item */
  LeadingView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /** Custom view for the trailing section of the call item */
  TrailingView?: (call: CometChat.Call | CometChat.CustomMessage) => JSX.Element;
  /** Flag to disable sound for incoming calls */
  disableSoundForCalls?: boolean;
  /** Path or identifier for a custom sound to play for incoming calls */
  customSoundForCalls?: string;
  /** Callback fired when the call is accepted */
  onAccept?: (message: CometChat.BaseMessage) => void;
  /** Callback fired when the call is declined */
  onDecline: (message: CometChat.BaseMessage) => void;
  /** Callback fired when an error occurs */
  onError?: (e: CometChat.CometChatException) => void;
  /** Optional custom call settings builder */
  callSettingsBuilder?: typeof CometChatCalls.CallSettingsBuilder;
  /** Custom style overrides for the incoming call component */
  style?: DeepPartial<IncomingCallStyle>;
}

/**
 * CometChatIncomingCall component.
 *
 * This component handles incoming calls by playing a sound, offering accept/decline buttons,
 * and showing an ongoing call screen if accepted. Custom views for various parts of the call UI
 * can be provided via props.
 *
 * @param {CometChatIncomingCallInterface} props - Component configuration props.
 * @returns {JSX.Element} The rendered incoming call UI.
 */
export const CometChatIncomingCall = (props: CometChatIncomingCallInterface): JSX.Element => {
  const {
    onAccept,
    onDecline,
    customSoundForCalls,
    disableSoundForCalls,
    ItemView,
    TitleView,
    SubtitleView,
    LeadingView,
    TrailingView,
    call,
    onError,
    callSettingsBuilder,
    style,
  } = props;
  // ENG-41333: own setting → enclosing component → global; drives the root and the context.
  const direction = useComponentLayoutDirection(props.layoutDirection);

  const theme = useTheme();
  const { t } = useCometChatTranslation();
  const [showCallScreen, setShowCallScreen] = useState(false);
  /**
   * The session this screen hands to CometChatOngoingCall once the call is answered.
   *
   * A session ID, where this used to keep the accepted `CometChat.Call` the deprecated
   * `CometChat.acceptCall` resolved with. The new flow makes NO accept API call at all (Call
   * Flow Revamp §3.3), so there is no server echo of the acceptance to read anything off: the
   * id comes from the call this screen was handed, or from the VoIP accepted event's payload.
   */
  const acceptedSessionId = useRef<string | undefined>(undefined);

  /**
   * This screen has started answering the call, and nothing may take that back.
   *
   * ## Why a latch, and why it is set BEFORE the request
   *
   * Answering makes the backend emit the `ongoing` call action, which the push packages map to
   * the ring-end reason `"answeredElsewhere"` — and that ring-end can reach this component
   * BEFORE `onCallAccepted` does, because `answerCall` has to wait for the signalling prepare
   * to settle while the push does not. {@link acceptedSessionId} is therefore still undefined
   * at the moment the event lands, so it cannot be what protects the answer; only a flag set
   * synchronously on the tap can. Answering immediately killed the call for exactly this
   * reason (P0, on device).
   *
   * ## Why the local state is the authority, and not the reason string
   *
   * The reason vocabulary is lossy and open by design (see `ringEndClosesIncomingCall`), so a
   * guard written as "every reason except the ones that mean answered" has to be right about a
   * set that the push packages are free to grow without this Kit. What this component knows
   * for certain is what IT did: the user tapped Answer. A ring ending after that is expected —
   * a ring ends BECAUSE it was answered — and is never a reason to throw the call away.
   *
   * Deliberately one-way. A latched answer that never completes leaves a screen up whose
   * Decline button still works; an answer dropped by a ring-end loses the call outright. Once
   * the call is joined, ending it belongs to the `OngoingCallListener` below (`onCallEnded`,
   * `onUserLeft`, `onError`), which speaks for the session the user is actually in.
   */
  const answerInitiated = useRef(false);

  /**
   * This screen has already told its parent the call is over.
   *
   * The decline button and `onRingEnded` can both reach that conclusion for the same call —
   * declining is itself a reason the ring ends — and calling `onDecline` twice would have the
   * parent unmount a screen it has already unmounted.
   */
  const dismissed = useRef(false);

  /** Reference to the call listener */
  const callListener = useRef<any>(undefined);
  /** Reference to the call settings builder instance */
  const callSettings = useRef<any>(undefined);

  /** The session id of the call this screen is showing. A meeting hides it in its custom data. */
  const sessionId: string | undefined =
    call?.getType?.() === MessageTypeConstants.meeting
      ? (call?.getCustomData?.() as any)?.sessionId
      : (call?.getSessionId?.() ?? call?.["sessionId"]);

  // Merge the default and custom styles for incoming calls.
  const incomingCallStyle = useMemo(() => {
    return deepMerge(theme.incomingCallStyle, style ?? {});
  }, [theme.incomingCallStyle, style]);

  /**
   * Tell the parent this screen is finished with, exactly once.
   *
   * `onDecline` is this component's ONLY way off screen — it owns no visibility state of its
   * own, the parent that rendered it decides — so every "this call is over" path has to come
   * through here or the screen stays up offering Answer for a call that no longer exists.
   */
  const dismiss = (endedCall?: CometChat.BaseMessage) => {
    if (dismissed.current) return;
    dismissed.current = true;
    CometChatSoundManager.pause();
    onDecline && onDecline(endedCall ?? (call as CometChat.BaseMessage));
  };

  /**
   * Decline the ringing call.
   *
   * `CometChatVoipNotifications.declineCall` replaces the deprecated
   * `CometChat.rejectCall(sessionId, CALL_STATUS.REJECTED)`, and it is not merely a rename: it
   * is the same path the notification's own Decline takes, so it also tears the native ring UI
   * down, decides `busy` instead of `rejected` when this device is genuinely on another call
   * (D4), and QUEUES the decline when it cannot be delivered — a decline that never reaches the
   * server leaves the caller ringing until the call times out, which is what the queue exists
   * to prevent. None of that is reproducible here.
   *
   * With the voip package absent there is no native ring and nothing to tear down, so the
   * decline goes straight out as the Calls SDK's own single exit verb,
   * `endCall(sessionId, 'rejected')` — which is exactly what the voip package sends internally.
   * It is NOT a fallback onto a deprecated API.
   *
   * UI first, request second, as everywhere else in this migration (RN-BUG-22): declining is a
   * local action and must not be able to leave the user stuck on a ringing screen because a
   * request failed. `declineCall` returns void and reports nothing at all, so there is no
   * success to wait for even in principle.
   */
  const endCall = () => {
    try {
      (call as CometChat.Call)?.setStatus?.(CometChat.CALL_STATUS.REJECTED);
    } catch (e) {
      // A custom `call` object that is not a Call model. Nothing local depends on the status.
    }
    CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallRejected, { call });
    dismiss();

    if (!sessionId) return;

    if (PushPackage.isVoipPackageInstalled) {
      try {
        PushPackage.CometChatVoipNotifications.declineCall(sessionId);
      } catch (e) {
        console.log("[CometChatIncomingCall] declineCall failed; UI already dismissed", e);
      }
      return;
    }

    const calls = CometChatCalls as any;
    if (!CallingPackage.isCallingPackageInstalled || typeof calls?.endCall !== "function") return;
    // Never rejects: the failure comes back as `error` on the result, so a .catch-only handler
    // would swallow every real failure silently.
    calls
      .endCall(sessionId, "rejected")
      .then((result: any) => {
        if (result?.error) {
          console.log("[CometChatIncomingCall] endCall(rejected) failed", result.error);
          onError && onError(result.error);
        }
      })
      .catch((err: any) => {
        console.log("[CometChatIncomingCall] endCall(rejected) threw", err);
      });
  };

  /**
   * Answer the incoming call.
   *
   * If a custom onAccept callback is provided, it is used instead of the default behavior.
   *
   * There is NO accept request any more, and that is the design rather than an omission: the
   * Call Flow Revamp's §3.3 says "no accept API call is made" — acceptance travels over the
   * signalling session, and joining the call IS accepting it. So the deprecated
   * `CometChat.acceptCall(sessionId)` has no replacement to call; what replaces it is mounting
   * the call.
   *
   * With the voip package installed, `answerCall` is still worth going through rather than
   * mounting directly, and the reason is RN-BUG-19. A call that rang on this device has a
   * signalling session the package PREPARED while it rang, and that prepare may still be in
   * flight when the user taps Answer (an answer at +2s, or simply a fast tap). The package's
   * `onCallAccepted` is raised only once it has settled; mounting on the tap instead would mint
   * a call token for a session whose prepare has not finished and the join would then never
   * complete — no success, no error, measured on device at 32s of silence. `answerCall` also
   * ends a live call first when this is a call-waiting answer, and dismisses the native ring.
   *
   * Without the voip package there is no prepare to wait for, so the mount happens on the tap.
   */
  const acceptCall = () => {
    CometChatSoundManager.pause();
    if (onAccept) {
      // The parent owns the call from here. It has just been told the call was ACCEPTED, so a
      // ring-end must not go on to tell it the same call was DECLINED through `onDecline`.
      answerInitiated.current = true;
      onAccept(call);
      return;
    }

    if (PushPackage.isVoipPackageInstalled && sessionId) {
      // Latched before the request, not after it and not in `onCallAccepted`: the `ongoing`
      // ring-end this answer provokes can arrive first (see the ref's own note).
      answerInitiated.current = true;
      try {
        // The mount happens in the onCallAccepted subscription below, not here.
        PushPackage.CometChatVoipNotifications.answerCall(sessionId);
        return;
      } catch (e) {
        console.log(
          "[CometChatIncomingCall] answerCall unavailable; joining the call directly",
          e
        );
      }
    }

    joinAcceptedCall(sessionId);
  };

  /**
   * Show the call: generate a token for the session and mount `CometChatCalls.Component`
   * (which is what CometChatOngoingCall does).
   *
   * Shared by the direct answer above and the VoIP `onCallAccepted` path, so both report the
   * acceptance the same way — `ccCallAccepted` carrying the local call object, which is the
   * same `CometChat.Call` the app handed this screen. It used to carry the server's echo of the
   * acceptance, and there no longer is one.
   */
  const joinAcceptedCall = (session?: string) => {
    if (!session) {
      console.log("[CometChatIncomingCall] no session id on this call; cannot join it");
      return;
    }
    acceptedSessionId.current = session;
    // Also latched here, for an answer this screen's own button did not make: the user tapped
    // Answer on the NATIVE ring instead, so `onCallAccepted` is the first this component hears
    // of it and `acceptCall` never ran.
    answerInitiated.current = true;
    try {
      (call as CometChat.Call)?.setStatus?.(CometChat.CALL_STATUS.ONGOING);
    } catch (e) {
      // Not a Call model; the status is cosmetic here.
    }
    setShowCallScreen(true);
    CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallAccepted, { call });
  };

  /**
   * Hang up the call this device is ON, as opposed to one that is merely ringing.
   *
   * `CometChatCalls.endSession()`, not `endCall(sessionId, status)`. The distinction is the one
   * place the new API is easy to get wrong: `EndCallStatus` is
   * `'rejected' | 'cancelled' | 'busy' | 'unanswered'` and there is deliberately NO `'ended'`
   * — every one of those four statuses describes a call that never connected. A live call is
   * ended by LEAVING it, which is what `endSession()` does, and the backend records the end
   * from the session itself. Reaching for `endCall` here would both fail to leave the session
   * and stamp the call log with a status that is not true.
   *
   * This replaces two deprecated `CometChat.endCall(sessionId)` calls — one on the in-call hang
   * up button, one on the remote party leaving. Both emitted `ccCallEnded` only from inside the
   * request's `then`, so a failed request left the user on a dead call screen (RN-BUG-22);
   * the event is emitted locally here for the same reason it is everywhere else in this
   * migration.
   */
  const hangUpLiveCall = () => {
    try {
      (call as CometChat.Call)?.setStatus?.(CometChat.CALL_STATUS.ENDED);
    } catch (e) {
      // Not a Call model; the status is cosmetic.
    }
    CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallEnded, { call });
    setShowCallScreen(false);
    acceptedSessionId.current = undefined;
    try {
      CometChatCalls.endSession();
    } catch (e) {
      console.log("[CometChatIncomingCall] endSession failed; UI already dismissed", e);
    }
  };

  /**
   * Checks if the provided call is a default CometChat call (not a custom meeting call).
   *
   * @param {CometChat.BaseMessage} ccCall - The call to check.
   * @returns {Boolean} True if it's a default call; otherwise, false.
   */
  function isDefaultCall(ccCall: CometChat.BaseMessage): Boolean {
    return ccCall.getCategory() === MessageCategoryConstants.call;
  }

  // Set up listeners and call settings on component mount.
  useEffect(() => {
    // THE RINGTONE IS THE NATIVE RING'S WHEN THE VOIP PACKAGE IS INSTALLED, NOT OURS.
    //
    // With `@cometchat/push-notifications-voip-react-native` present, a call that arrives is
    // already ringing before JavaScript hears about it: CallKit on iOS and the ring service on
    // Android play the device's own ringtone from native, on a call push, whether or not this
    // app is running. Playing the Kit's ringtone on top of that is two ringtones at once, out
    // of phase, with only one of them stoppable from here.
    //
    // The Kit keeps its own ringtone for an install WITHOUT the voip package, where this
    // component is an app's self-managed incoming-call screen (its own signalling, its own
    // websocket) and nothing else makes a sound. `disableSoundForCalls` still wins over both.
    const ringtoneIsNative = PushPackage.isVoipPackageInstalled;
    if (
      call &&
      !disableSoundForCalls &&
      !ringtoneIsNative &&
      call.getType() !== MessageTypeConstants.meeting
    ) {
      // Play a custom or default incoming call ringtone.
      if (customSoundForCalls) {
        CometChatSoundManager.play("incomingCall", customSoundForCalls);
      } else {
        CometChatSoundManager.play("incomingCall");
      }
    }

    // What replaces the Chat SDK `CallListener` this screen used to carry.
    //
    // That listener's one handler was `onIncomingCallCancelled`, and all it did was stop the
    // ringtone — it left the screen itself up, still offering Answer for a call the caller had
    // already given up on. `onRingEnded` is strictly more than that: it fires for EVERY way a
    // ring can stop (cancelled, declined elsewhere, rang out, the backend's auto-end) and says
    // which, so this screen can come down instead of only going quiet.
    //
    // The package's own documentation says to close on every reason except `"answered"`. THAT
    // RULE IS NOT THE ONE APPLIED HERE, because following it shipped a P0: answering a call
    // makes the backend emit the `ongoing` action, which the push packages map to
    // `"answeredElsewhere"` — not `"answered"` — so the user's own answer closed this screen
    // and killed the call. Two things replace it, and they are layered on purpose: a local
    // answer short-circuits the handler entirely (see `answerInitiated`), and what remains
    // closes only on an allow-list of reasons that really are endings
    // (`ringEndClosesIncomingCall`), so a reason this build has never heard of leaves the
    // screen up rather than throwing a live call away.
    //
    // It also reaches a BACKGROUNDED app, which the Chat SDK listener could not: a cancel
    // arrives over the calling websocket the package's signalling join holds open, where the
    // platform websocket is silent and no cancel push is sent at all.
    //
    // `onCallRinging` is deliberately NOT subscribed to. It carries the ring for a call this
    // screen is already being shown FOR — the app passed it in as the `call` prop — so there is
    // nothing in it this component does not already have, and its one unique job (replaying a
    // ring that cold-started the app, before any listener existed) belongs to whatever decides
    // to render this screen, not to the screen itself.
    const voipSubscriptions: Array<() => void> = [];
    if (PushPackage.isVoipPackageInstalled) {
      const voip = PushPackage.CometChatVoipNotifications;
      try {
        voipSubscriptions.push(
          voip.onRingEnded((event: PNCallLifecycleEventLike) => {
            if (sessionId && event?.sessionId && event.sessionId !== sessionId) return;

            // THE LOCAL ANSWER WINS, whatever the reason says — and failing that, the screen
            // comes down only on a reason that genuinely means the ring is over. Both halves
            // live in `ringEndClosesIncomingCall` so that they are one assertable decision
            // rather than two conditions in a subscription no test can reach; its own doc
            // carries the reasoning.
            const answeredHere = answerInitiated.current || !!acceptedSessionId.current;
            const willClose = ringEndClosesIncomingCall(event?.reason, { answeredHere });
            if (!willClose) return;

            // The status comes from `callStatusFromEndEvent` (raw action where recognised,
            // else the lossy reason; see its doc). Only the STATUS reads `callAction`: the
            // dismiss decision above stays on `reason`, the closed vocabulary, because
            // `callAction` is an open wire string.
            try {
              (call as CometChat.Call)?.setStatus?.(
                callStatusFromEndEvent(event)
              );
            } catch (e) {
              // Not a Call model; the status is cosmetic.
            }
            dismiss();
          })
        );

        // The other half of `answerCall`: the package raises this once the call is answered AND
        // its signalling session has settled, which is the moment it is safe to mint a token
        // and join (see acceptCall). It also covers an answer made from the NATIVE ring while
        // this screen was up — the user tapped Answer on the notification, not on our button —
        // so the screen follows the call instead of being left behind by it.
        voipSubscriptions.push(
          voip.onCallAccepted((info: PNCallInfoLike) => {
            if (sessionId && info?.sessionId && info.sessionId !== sessionId) return;
            joinAcceptedCall(info?.sessionId ?? sessionId);
          })
        );
      } catch (e) {
        // A voip package without these events: an older 2.0 alpha, or a broken build. The
        // screen then behaves as it did before — it just cannot dismiss itself on a cancel.
        console.log("[CometChatIncomingCall] could not subscribe to the VoIP ring events", e);
      }
    }

    // Create an ongoing call listener for managing call events.
    callListener.current = new CometChatCalls.OngoingCallListener({
      onCallEnded: () => {
        // Same guard as CometChatOutgoingCall: the SDK maps an empty roster onto this callback,
        // which is only an ending for a 1:1 call. A group call the user is still joined to is
        // not over because the others left.
        if (
          !callEndedIsRealEnding((CometChatCalls as any)?.getActiveSession?.(), {
            isOneToOne: (call as CometChat.Call)?.getReceiverType?.() === CometChat.RECEIVER_TYPE.USER,
          })
        ) {
          console.log(
            "[CometChatIncomingCall] onCallEnded ignored: a group call whose session is still joined"
          );
          return;
        }
        CometChatCalls.endSession();
        // `CometChat.clearActiveCall()` is gone, not replaced: nothing in this flow ever sets a
        // Chat SDK active call for it to clear. The call was created by `CometChatCalls` and
        // lives entirely in the Calls SDK's one session, which `endSession()` above has just
        // torn down.
        CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallEnded, { call });
        setShowCallScreen(false);
        acceptedSessionId.current = undefined;
      },
      onCallEndButtonPressed: () => {
        if (isDefaultCall(call)) {
          hangUpLiveCall();
        }
      },
      onUserLeft: (user: CometChat.User) => {
        if (isDefaultCall(call)) {
          hangUpLiveCall();
        }
      },
      onError: (error: CometChat.CometChatException) => {
        CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallFailed, { error });
        onError && onError(error);
      },
    });

    // Initialize call settings using the provided builder or default values.
    callSettings.current =
      callSettingsBuilder?.setCallEventListener(callListener.current) ??
      new CometChatCalls.CallSettingsBuilder()
        .enableDefaultLayout(true)
        .setCallEventListener(callListener.current)
        .setIsAudioOnlyCall(call["type"] === "audio");

    // Cleanup listeners and pause any sounds on unmount.
    return () => {
      CometChatUIEventHandler.removeCallListener(listnerID);
      // Each VoIP subscription hands back its own unsubscriber. Leaving them attached would
      // leak one per incoming call, and a stale onCallAccepted would mount a call screen for a
      // component that is no longer rendered.
      voipSubscriptions.forEach((off) => {
        try {
          off();
        } catch (e) {
          // already gone
        }
      });
      CometChatSoundManager.pause();
    };
  }, []);

  /**
   * If the call is accepted, render the ongoing call screen.
   */
  if (showCallScreen) {
    return (
      <CometChatOngoingCall
        sessionID={acceptedSessionId.current!}
        onError={onError}
        callSettingsBuilder={callSettings.current}
      />
    );
  }

  /**
   * Render a custom ItemView if provided.
   */
  if (ItemView) {
    return ItemView(call);
  }

  /**
   * Render the default incoming call overlay with header and action buttons.
   */
  return (
    <LayoutDirectionContext.Provider value={direction}>
    <SafeAreaView style={[styles.overlay, directionStyle(direction)]}>
      <View style={[incomingCallStyle.containerStyle, { width: "100%" }]}>
        {/* Top row: LeadingView, Title/Subtitle, TrailingView */}
        <View style={styles.topRow}>
          {LeadingView && LeadingView(call)}
          <View>
            {TitleView ? (
              TitleView(call)
            ) : (
              <Text style={incomingCallStyle.titleTextStyle}>
                {stripBidiControls(call["sender"]?.["name"]) || t("INCOMING_CALL")}
              </Text>
            )}

            {SubtitleView ? (
              SubtitleView(call)
            ) : (
              <View style={styles.rowInline}>
                <Icon
                  name='call-fill'
                  size={16}
                  containerStyle={{ marginTop: 4, marginEnd: 4 }}
                />
                <Text style={incomingCallStyle.subtitleTextStyle}>
                  {call?.["type"] === CallTypeConstants.audio
                    ? t("INCOMING_AUDIO_CALL")
                    : t("INCOMING_VIDEO_CALL")}
                </Text>
              </View>
            )}
          </View>

          {TrailingView ? (
            TrailingView(call)
          ) : (
            <CometChatAvatar
              name={call?.["sender"]?.["name"]}
              image={{ uri: call?.["sender"]?.["avatar"] }}
              style={incomingCallStyle.avatarStyle}
            />
          )}
        </View>

        {/* Buttons row */}
        <View style={[styles.bottomRow, { marginTop: 16 }]}>
          <TouchableOpacity onPress={endCall} style={incomingCallStyle.declineCallButtonStyle}>
            <Text style={incomingCallStyle.declineCallTextStyle}>{t("DECLINE")}</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={acceptCall} style={incomingCallStyle.acceptCallButtonStyle}>
            <Text style={incomingCallStyle.acceptCallTextStyle}>{t("ACCEPT")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
    </LayoutDirectionContext.Provider>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 10,
    right: 10,
    bottom: 0,
    zIndex: 99999,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bottomRow: {
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    alignItems: "center",
  },
  rowInline: {
    flexDirection: "row",
    alignItems: "center",
  },
});
