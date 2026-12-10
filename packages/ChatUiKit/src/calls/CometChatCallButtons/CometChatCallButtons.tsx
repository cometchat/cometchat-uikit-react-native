let __listenerIdCounter = 0;
import { CometChat } from "@cometchat/chat-sdk-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorValue,
  DimensionValue,
  ImageSourcePropType,
  ImageStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { CometChatUIKit } from "../../shared/CometChatUiKit/CometChatUIKit";
import { CallTypeConstants } from "../../shared/constants/UIKitConstants";
import { CometChatUIEventHandler } from "../../shared/events/CometChatUIEventHandler/CometChatUIEventHandler";
import { deepMerge } from "../../shared/helper/helperFunctions";
import { Icon } from "../../shared/icons/Icon";
import { permissionUtil } from "../../shared/utils/PermissionUtil";
import { useTheme } from "../../theme";
import { useCompTheme } from "../../theme/hook";
import { CallUIEvents } from "../CallEvents";
import { CometChatOutgoingCall, OutgoingCallConfiguration } from "../CometChatOutgoingCall";
import { CallButtonStyle } from "./style";
import { DeepPartial } from "../../shared/helper/types";
import { CallingPackage } from "../CallingPackage";
import {
  buildGroupMeetingMessage,
  CallInitiationUtils,
  groupCallOfflineRefusal,
  InitiateCallOutcome,
} from "../CallInitiation";
import { isQuietRejection } from "../../shared/offline/send";
import { JSX } from "react";
import { LayoutDirectionContext, directionStyle, useComponentLayoutDirection } from "../../shared/helper/layoutDirection";

const CometChatCalls = CallingPackage.CometChatCalls;


/**
 * Props for the CometChatCallButtons component.
 *
 * @interface CometChatCallButtonsInterface
 */
export interface CometChatCallButtonsInterface {
  /** Lays this component out `"ltr"` or `"rtl"`, overriding the kit's global `layoutDirection`. Not set = inherit. */
  layoutDirection?: "ltr" | "rtl";
  /**
   * CometChat.User object.
   */
  user?: CometChat.User;
  /**
   * CometChat.Group object.
   */
  group?: CometChat.Group;
  /**
   * Should the voice call icon be shown.
   */
  hideVoiceCallButton?: boolean;
  /**
   * Should the video call icon be shown.
   */
  hideVideoCallButton?: boolean;
  /**
   * Callback to handle errors.
   *
   * @param {CometChat.CometChatException} e - The exception object.
   */
  onError?: (e: CometChat.CometChatException) => void;
  /**
   * Function to build call settings.
   *
   * @param {CometChat.User} [user] - The user object.
   * @param {CometChat.Group} [group] - The group object.
   * @param {boolean} [isAudioOnly] - Flag indicating if the call is audio only.
   * @returns {CometChatCalls.CallSettingsBuilder} The call settings builder.
   */
  callSettingsBuilder?: (
    user?: CometChat.User,
    group?: CometChat.Group,
    isAudioOnly?: boolean
  ) => typeof CometChatCalls.CallSettingsBuilder;
  /**
   * Configuration for outgoing calls.
   */
  outgoingCallConfiguration?: OutgoingCallConfiguration;
  /**
   * Custom style overrides for the call button.
   */
  style?: DeepPartial<CallButtonStyle>;
}

/**
 * CometChatCallButtons component.
 *
 * This component renders call action buttons (voice and video) and handles call initiation,
 * outgoing call screen, and call events.
 *
 * @param {CometChatCallButtonsInterface} props - Component properties.
 * @returns {JSX.Element} The rendered component.
 */
export const CometChatCallButtons = (props: CometChatCallButtonsInterface): JSX.Element => {
  const {
    user,
    group,
    hideVoiceCallButton = false,
    hideVideoCallButton = false,
    onError,
    callSettingsBuilder,
    outgoingCallConfiguration,
    style = {},
  } = props;
  // ENG-41333: own setting → enclosing component → global; drives the root and the context.
  const direction = useComponentLayoutDirection(props.layoutDirection);

  const theme = useTheme();
  const compTheme = useCompTheme();

  // Merge default and custom styles for call buttons
  const callButtonStyles = useMemo(() => {
    return deepMerge(theme.callButtonStyles, compTheme.callButtonStyles ?? {}, style);
  }, [theme, compTheme, style]);

  const [disableButton, setDisableButton] = useState(false);
  const [showOutgoingCallScreen, setShowOutgoingCallScreen] = useState(false);

  const outGoingCall = useRef<CometChat.Call | CometChat.CustomMessage>(undefined);
  const callType = useRef<typeof CometChat.CALL_TYPE.AUDIO | typeof CometChat.CALL_TYPE.VIDEO>(undefined);
  const loggedInUser = useRef<CometChat.User>(undefined);
  /** A group meeting message is being sent: a second press would send a second meeting. */
  const groupSendInFlight = useRef(false);
  /**
   * This instance's name on the UI event bus — PER INSTANCE, not per module.
   *
   * `CometChatUIEventHandler.addCallListener` replaces any listener with the same name and
   * `removeCallListener` removes by name, so one module-scoped id shared by every mounted copy
   * meant the second copy to mount silently replaced the first one's handlers, and the first to
   * unmount deleted everyone's. Several copies are normal: ThreadView's header mounts a hidden
   * one beside the Messages header's. Opening a thread and coming back left the Messages header
   * with no `ccCallRejected` / `ccCallEnded` handler, so cancelling from it left the outgoing
   * screen up.
   */
  // Lazy initialiser, so the id is minted once per instance rather than on every render.
  const [listenerId] = useState(
    () => "callEventListener_" + Date.now() + "_" + ++__listenerIdCounter
  );

  /**
   * Is this device already on a call? Replaces `CometChat.getActiveCall()`, which in the Calls
   * SDK 5.1 flow is always null — nothing in the new flow sets a Chat SDK active call.
   *
   * It reads the session STATE, not merely whether a session object exists, and that
   * distinction is the whole of RN-BUG-15. `getActiveSession()` is the SDK's ONE session
   * object and reports a signalling-only prepare — the pre-join the push SDK's voip package
   * makes on an incoming call, and the one CometChatOutgoingCall makes on an outgoing one —
   * exactly as it reports a call in progress. A busy gate that stops at "is there a session"
   * therefore refuses to place a call for the whole of the next prepare's lifetime (up to
   * `prepareTimeout`, five minutes), and the symptom is calling working once and then silently
   * not working again.
   *
   * So only `joining` / `joined` count as busy, and the test is positive: an unreadable state
   * lets the call through, where the server's own SESSION_ALREADY_ACTIVE still catches a real
   * collision. Blocking a legitimate call is the worse failure.
   */
  const isAlreadyInACall = (): boolean => {
    const calls = CometChatCalls as any;
    if (typeof calls?.getActiveSession !== "function") return false;
    try {
      const active = calls.getActiveSession();
      if (!active) return false;
      const state = active.getSessionState?.();
      return state === "joining" || state === "joined";
    } catch (e) {
      console.log("[CometChatCallButtons] could not read the active session", e);
      return false;
    }
  };

  /**
   * Place the call through the Calls SDK — through `CallInitiationUtils.initiateCall`, the one
   * place the Kit places a call (the Android kit's `CallInitiationUtils.initiateUserCall`).
   *
   * That helper owns everything easy to get wrong at a call site: the `sessionSettings` the
   * caller's session is PREPARED with (`sessionType`, and `isPeerCall: true` for a 1:1 — see its
   * `sessionSettingsFor` for why both can only land there), reading `result.error` because
   * `initiateCall` never rejects, and pouring the POJO into a `CometChat.Call`. Call Logs' redial
   * and the sample app's user details go through the same helper, so the three cannot drift
   * again.
   *
   * A failure — no network, a rejected request, SESSION_ALREADY_ACTIVE from the server's own
   * busy check, USER_NOT_LOGGED_IN (CallingExtension's Calls SDK login did not happen), or no
   * Calls SDK installed — surfaces as `ccCallFailed` and `onError`.
   *
   * The caller is ALREADY in its own session when this resolves: initiateCall prepares the new
   * session itself (the signalling-only join), which keeps the caller from sitting outside a room
   * it created (IOS-12). The outgoing screen's own `connect(sessionId)` is therefore a no-op for
   * this session by design; the MEDIA join happens when the callee accepts and
   * CometChatOngoingCall mounts CometChatCalls.Component.
   */
  const initiateWithCallsSDK = (
    type: any,
    receiverID: string,
    receiverType: string
  ): Promise<InitiateCallOutcome> =>
    CallInitiationUtils.initiateCall({
      receiverId: receiverID,
      receiverType,
      callType: type,
      receiver: user ?? group,
      sender: loggedInUser.current,
    });

  /**
   * Initiates a call based on the provided call type.
   *
   * @param {any} type - The type of call (audio or video).
   */
  const makeCall = (type: any): void => {
    if (type == CallTypeConstants.audio || type == CallTypeConstants.video) {
      var receiverID = user ? user.getUid() : group ? group.getGuid() : undefined;
      var callType = type;
      // For group calls, send a custom meeting message (shared with Call Logs' redial).
      if (group) {
        // Never queue a group call invite while offline (ENG-57334; see groupCallOfflineRefusal).
        // Checked BEFORE the in-flight guard: a send the queue holds keeps the guard set, and an
        // offline press must still be reported rather than silently ignored.
        const offlineError = groupCallOfflineRefusal();
        if (offlineError) {
          // `{ error }`, the shape the kit's own `ccCallFailed` listener takes (CometChatOutgoingCall).
          CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallFailed, { error: offlineError });
          onError && onError(offlineError);
          return;
        }
        if (groupSendInFlight.current) return;
        groupSendInFlight.current = true;
        CometChatUIKit.sendCustomMessage(
          buildGroupMeetingMessage(group, callType, loggedInUser.current)
        )
          .then((res) => {
            groupSendInFlight.current = false;
            outGoingCall.current = res as CometChat.CustomMessage;
            setShowOutgoingCallScreen(true);
            CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccOutgoingCall, { call: res });
          })
          .catch((rej) => {
            groupSendInFlight.current = false;
            if (isQuietRejection(rej)) return; // the session ended or the cache was reset: nothing to report
            console.log("custom msg error", rej);
            onError && onError(rej);
          });
      } else {
        var receiverType = user
          ? CometChat.RECEIVER_TYPE.USER
          : group
          ? CometChat.RECEIVER_TYPE.GROUP
          : undefined;
        if (!receiverID || !receiverType) return;

        // Nothing in the new flow sets a Chat SDK active call, so this is the only busy check
        // there is. It runs before anything is created, because the far side starts ringing
        // the moment the call exists.
        if (isAlreadyInACall()) {
          console.log("[CometChatCallButtons] already on a call; not placing another");
          return;
        }

        // The state contract is unchanged whichever SDK places the call: outGoingCall.current
        // holds a CometChat.Call, showOutgoingCallScreen goes true, ccOutgoingCall carries the
        // call. CometChatOutgoingCall and the sample apps read exactly those three.
        const onInitiated = (initiatedCall: CometChat.Call) => {
          outGoingCall.current = initiatedCall;
          setDisableButton(true);
          setShowOutgoingCallScreen(true);
          CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccOutgoingCall, {
            call: outGoingCall.current,
          });
        };

        const onInitiateFailed = (error: any, call: CometChat.Call) => {
          console.log("Call initialization failed with exception:", error);
          CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallFailed, { call });
          onError && onError(error);
        };

        initiateWithCallsSDK(callType, receiverID, receiverType).then((outcome) => {
          if (outcome.kind === "initiated") onInitiated(outcome.call);
          else onInitiateFailed(outcome.error, outcome.call);
        });
      }
    } else {
      console.log(
        "Invalid call type.",
        type,
        CallTypeConstants.audio,
        type != CallTypeConstants.audio || type != CallTypeConstants.video
      );
      return;
    }
  };

  /**
   * Initiates a voice call.
   *
   * Checks for necessary permissions before making the call.
   */
  const makeVoiceCall = async (): Promise<void> => {
    if (disableButton) return;

    if (!(await permissionUtil.startResourceBasedTask(["mic"]))) {
      return;
    }

    callType.current = CallTypeConstants.audio;
    makeCall(CallTypeConstants.audio);
  };

  /**
   * Initiates a video call.
   *
   * Checks for necessary permissions (mic and camera) before making the call.
   */
  const makeVideoCall = async (): Promise<void> => {
    if (disableButton) return;

    if (!(await permissionUtil.startResourceBasedTask(["mic", "camera"]))) {
      return;
    }

    callType.current = CallTypeConstants.video;
    makeCall(CallTypeConstants.video);
  };

  /**
   * Withdraw the outgoing call this user placed — the hang-up on the outgoing call screen.
   *
   * Two things changed here, and both are deliberate.
   *
   * It goes through `CometChatCalls.endCall(sessionId, 'cancelled')` instead of the deprecated
   * `CometChat.rejectCall(sessionId, CALL_STATUS.CANCELLED)`. `endCall` also tears down the
   * local session before it makes its request — the caller's prepare, still in flight while it
   * rings — so the cancel stops this device looking busy to itself as well as stopping the
   * callee's phone. There is no second route any more: wave 1 kept the deprecated `rejectCall`
   * for a call its Chat SDK fallback had placed, and with that fallback gone every call this
   * component places is a Calls SDK call, so the `initiatedWithCallsSdk` ref that remembered
   * which is gone too.
   *
   * And the UI is dismissed FIRST, with ccCallRejected emitted locally rather than from inside
   * the request's `then`. That is RN-BUG-22: emitting only on success left the user stuck on a
   * dead call screen whenever the request failed — which post-migration is the NORMAL outcome
   * of the deprecated call, since the Chat SDK has no record of a call the Calls SDK created.
   * Hanging up is a local action and must not depend on a network call. The event therefore
   * carries the local call object rather than the server's echo of it; it is the same
   * `CometChat.Call` the ccOutgoingCall event carried, with its status set to cancelled.
   *
   * ## The session has to be given up BEFORE the request, and awaited
   *
   * The sentence above — "`endCall` also tears down the local session before it makes its
   * request" — was half right in a way that cost three tickets. `endCall` does tear the session
   * down, but when it finds one for the call being ended it ALSO stops there: it broadcasts the
   * status into the conference, leaves, and returns `{ error: null }` WITHOUT making its
   * `PUT /calls/{sessionId}`. A caller that is merely ringing always has such a session, because
   * `CometChatOutgoingCall.connectForRinging` prepared one — so every cancel this component sent
   * reported success and told the server nothing, and the callee's phone went on ringing until
   * something else noticed (5s on Android, 10-25s on iOS: ENG-41340 / ENG-41343 / ENG-41350).
   *
   * `endRingingCall` is what makes the request happen: it gives the prepared session up and
   * AWAITS it before calling `endCall`. The await is the point —
   * `CometChatOutgoingCall.releasePreparedSession` has already called the SDK's static
   * `leaveSession()` by now, but that one returns before doing anything. Its own doc carries the
   * full mechanism and the safety rule it defers to.
   *
   * The UI is dismissed above this, synchronously, exactly as before: the await delays only the
   * network call, never the user's own screen.
   */
  const cancelOutgoingCall = (call?: CometChat.Call) => {
    const sessionId = call?.getSessionId?.();

    try {
      call?.setStatus?.(CometChat.CALL_STATUS.CANCELLED);
    } catch (e) {
      // A custom `call` prop that is not a Call model. Nothing depends on the status locally.
    }
    CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallRejected, { call });

    if (!sessionId) return;

    // Not awaited by this component: hanging up stays a local action (RN-BUG-22) and nothing on
    // screen waits for the result. `CallInitiationUtils.endCall` is `endRingingCall` and never
    // rejects; a failure comes back as `error` on the result, which is why there is no `.catch`
    // here doing the reporting.
    void CallInitiationUtils.endCall(sessionId, "cancelled").then((result) => {
      if (result?.error) {
        console.log("[CometChatCallButtons] endCall(cancelled) failed", result.error);
        onError && onError(result.error);
      }
    });
  };

  // Set up event listeners and logged-in user on mount.
  useEffect(() => {
    CometChat.getLoggedinUser()
      .then((user) => (loggedInUser.current = user!))
      .catch((rej: CometChat.CometChatException) => {
        onError && onError(rej);
      });

    // THERE IS NO CHAT SDK CALL LISTENER IN THIS COMPONENT ANY MORE, AND THE OUTGOING CALL
    // SCREEN IS STILL DISMISSED ON A DECLINE. That second half is the part worth being sure
    // about, because losing it is a stuck-call-screen regression (RN-BUG-22's twin).
    //
    // All four handlers it used to carry are gone:
    // - onOutgoingCallAccepted only logged. The accept is handled where it belongs, in
    //   CometChatOutgoingCall, which hands over to CometChatOngoingCall.
    // - onIncomingCallReceived / onIncomingCallCancelled only toggled `disableButton` so the
    //   user could not place a call while their own phone was ringing, and wrote to two pieces
    //   of state nothing ever read. The busy gate (isAlreadyInACall) is the replacement for
    //   "already on a call"; a merely RINGING incoming call deliberately no longer disables
    //   these buttons, because a ring is a prepared session and treating a prepare as busy is
    //   RN-BUG-15.
    // - onOutgoingCallRejected closed the outgoing call screen when the CALLEE declined. That
    //   job now belongs to CometChatOutgoingCall, which is signalling-joined to the call's own
    //   session and emits `ccCallRejected` when it learns the call ended while ringing — and
    //   the ccCallRejected handler below is what already cleared this screen for a cancel, so
    //   the dismissal routes through a contract that was always here rather than a new
    //   listener. Read onRemoteEnded in CometChatOutgoingCall before relying on the
    //   promptness: on a decline it depends on the backend closing the room, and the 45-second
    //   ring deadline is the backstop that guarantees the screen comes down at all.
    CometChatUIEventHandler.addCallListener(listenerId, {
      ccCallRejected: (call: CometChat.Call) => {
        outGoingCall.current = undefined;
        setShowOutgoingCallScreen(false);
        setDisableButton(false);
      },
      ccCallEnded: () => {
        outGoingCall.current = undefined;
        setShowOutgoingCallScreen(false);
        setDisableButton(false);
      },
    });

    return () => {
      CometChatUIEventHandler.removeCallListener(listenerId);
    };
  }, []);

  return (
    <LayoutDirectionContext.Provider value={direction}>
    <View style={[callButtonStyles.containerStyle as ViewStyle, directionStyle(direction)]}>
      {!hideVoiceCallButton && (
        <TouchableOpacity onPress={() => makeVoiceCall()}>
          <Icon
            name='call'
            height={callButtonStyles?.audioCallButtonIconStyle?.height as DimensionValue}
            width={callButtonStyles?.audioCallButtonIconStyle?.width as DimensionValue}
            color={callButtonStyles?.audioCallButtonIconStyle?.tintColor as ColorValue}
            imageStyle={callButtonStyles?.audioCallButtonIconStyle as ImageStyle}
            icon={callButtonStyles?.audioCallButtonIcon as JSX.Element | ImageSourcePropType}
            containerStyle={callButtonStyles?.audioCallButtonIconContainerStyle as ImageStyle}
          />
        </TouchableOpacity>
      )}
      {!hideVideoCallButton && (
        <TouchableOpacity onPress={() => makeVideoCall()}>
          <Icon
            name='videocam'
            height={callButtonStyles?.videoCallButtonIconStyle?.height as DimensionValue}
            width={callButtonStyles?.videoCallButtonIconStyle?.width as DimensionValue}
            color={callButtonStyles?.videoCallButtonIconStyle?.tintColor as ColorValue}
            imageStyle={callButtonStyles?.videoCallButtonIconStyle as ImageStyle}
            icon={callButtonStyles?.videoCallButtonIcon as JSX.Element | ImageSourcePropType}
            containerStyle={callButtonStyles?.videoCallButtonIconContainerStyle as ImageStyle}
          />
        </TouchableOpacity>
      )}
      {showOutgoingCallScreen && (
        <CometChatOutgoingCall
          call={outGoingCall.current}
          onEndCallButtonPressed={(call) => cancelOutgoingCall(call)}
          {...(callSettingsBuilder
            ? {
                callSettingsBuilder: callSettingsBuilder(
                  props.user,
                  props.group,
                  callType.current == CallTypeConstants.audio ? true : false
                ),
              }
            : {})}
          {...outgoingCallConfiguration}
        />
      )}
    </View>
    </LayoutDirectionContext.Provider>
  );
};
