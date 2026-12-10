/**
 * VoIP calling — `@cometchat/push-notifications-voip-react-native` 2.0.
 *
 * The calls package rings the phone and nothing else: CallKit on iOS, a full-screen ringing
 * screen on Android. **Joining the call is the app's job** — the package hands over an
 * accepted call (`onCallAccepted`) and stops there.
 *
 * It does not replace the core package. Calls still need a push token, and the core owns
 * token registration for every transport including PushKit's, so `CometChatPushNotifications
 * .init()` runs first even in an app that only takes calls.
 *
 * This app does chat too, so it uses the CHAT shape: the core is initialised with the whole
 * configuration and `CometChatVoipNotifications.init()` is then called with no argument. That
 * initialisation happens at the app's entry point, in CometChatPushBoot — early enough for a
 * call push that cold-launched the process. This file only re-wires it for the logged-in user.
 */
import {
  CometChatVoipNotifications,
  type PNCallInfo,
  type PNCallEndEvent,
} from '@cometchat/push-notifications-voip-react-native';

import {CometChatPushNotifications} from '@cometchat/push-notifications-react-native';
import {CometChatCalls} from '@cometchat/calls-sdk-react-native';

import {navigate, navigationRef} from '../navigation/NavigationService';
import {navigateToConversation} from './helper';
import {pushBoot, refreshPushAfterLogin} from './CometChatPushBoot';

/**
 * Resolve once the NavigationContainer is ready (React Navigation's documented `isReady()` +
 * `'ready'` event). A tap that cold-starts the app is delivered as soon as setup runs, which
 * can be before App has rendered the navigator; navigating then is silently dropped.
 */
function whenNavigationReady(): Promise<void> {
  if (navigationRef.isReady()) {
    return Promise.resolve();
  }
  return new Promise(resolve => {
    const unsubscribe = navigationRef.addListener('ready', () => {
      unsubscribe();
      resolve();
    });
  });
}

/**
 * Wire up calling. Call after the core package's `init()`, and again after each login — it
 * re-wires without leaking listeners.
 *
 * Returns a cleanup for the same reason the chat side does: the package keeps handlers until
 * they are removed, so a logout/login cycle would otherwise fire each one twice.
 */
export function setupVoipOnLogin(): () => void {
  console.log('[CometChatVoip] wiring the 2.0 calls package');

  const subs = [
    // Tap a chat notification -> open the conversation, and the thread for a thread reply.
    CometChatPushNotifications.onNotificationTap(async info => {
      await whenNavigationReady();
      navigateToConversation(navigationRef, {
        receiverType: info.receiverType,
        sender: info.sender,
        conversationId: info.conversationId,
        parentId: info.parentMessageId ?? undefined,
        tag: info.messageId, // the reply to highlight in the thread
      });
    }),

    // The user answered from the native call UI. There is no accept API to call: joining the
    // session (mounting CometChatCalls.Component on the call screen) is the accept.
    CometChatVoipNotifications.onCallAccepted((info: PNCallInfo) => {
      if (__DEV__) console.log('[CometChatVoip] onCallAccepted:', JSON.stringify(info));
      navigate('OngoingCallScreen', {
        sessionId: info.sessionId,
        callType: info.callType,
      });
    }),

    // Cancelled, declined, rang out, or ended elsewhere.
    CometChatVoipNotifications.onCallEnded((e: PNCallEndEvent) => {
      if (__DEV__) console.log('[CometChatVoip] onCallEnded:', JSON.stringify(e));
      // A call ended from the iOS CallKit UI is NOT seen by the Calls SDK's own
      // OngoingCallListener, so nothing else tears it down: the media session keeps running.
      // Do here what the in-app end button does — leave the session — then leave the screen.
      // Best-effort: a call already ended by the far side makes it redundant, not wrong.
      //
      // Leaving is the whole of it: a 1:1 is prepared as a peer call, so leaving it ends it for
      // both sides and the backend records the end from the session.
      //
      // Only for the call this device is IN. The event can name another session (a waiting call
      // that ended while the user is on this one), and the Calls SDK has one session, so an
      // unconditional endSession() would hang up the live call for someone else's ending.
      let activeId: string | undefined;
      try {
        activeId = CometChatCalls.getActiveSession()?.sessionId ?? undefined;
      } catch {
        // unreadable — treat as no live session
      }
      if (activeId && e.sessionId !== activeId) {
        if (__DEV__) {
          console.log(
            `[CometChatVoip] onCallEnded for ${e.sessionId}, not the live session (${activeId}) — leaving it alone`,
          );
        }
        return;
      }
      if (activeId) {
        try {
          CometChatCalls.endSession();
        } catch {
          // already gone — nothing to end
        }
      }
      const onCallScreen =
        navigationRef.isReady?.() &&
        navigationRef.getCurrentRoute?.()?.name === 'OngoingCallScreen';
      if (onCallScreen) navigate('BottomTabNavigator', undefined as never);
    }),
  ];

  // Push itself is initialised at the app's ENTRY POINT, not here — see CometChatPushBoot.
  // A call push can be what started the process, and initialising on login means the ring
  // window is already gone by the time it runs.
  //
  // What is still needed here is a RE-WIRE for the user who just logged in: init() re-attaches
  // the listeners without leaking the previous set, and the calls package takes no config on
  // this path because the core already has it.
  (async () => {
    try {
      await pushBoot;
      // The boot init ran before the Chat SDK and before login, so it could not save the chat
      // settings a killed process needs, and its token registration had no auth token to use.
      // Re-running it here, with the same config, fixes both.
      await refreshPushAfterLogin();
      await CometChatVoipNotifications.init();
      console.log('[CometChatVoip] ready — VoIP token registering');
    } catch (e) {
      console.log('[CometChatVoip] setup error', e);
    }
  })();

  return () => {
    subs.forEach(off => off());
    CometChatVoipNotifications.dispose();
  };
}

/** Forget this device's call identity. Call alongside the core package's `unregister()`. */
export function clearVoipIdentity(): void {
  CometChatVoipNotifications.clearIdentity();
}
