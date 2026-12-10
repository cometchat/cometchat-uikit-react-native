import { CometChat } from "@cometchat/chat-sdk-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, LayoutChangeEvent, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CallingPackage } from "../CallingPackage";
import {
  CONNECTION_CLOSED_EVENT,
  connectionClosedEndsCall,
  preparedSessionCanBePromoted,
  releasePreparedSessionForJoin,
} from "../PreparedSession";
import { CometChatUIEventHandler } from "../../shared/events/CometChatUIEventHandler/CometChatUIEventHandler";
import { CallUIEvents } from "../CallEvents";
import { useCometChatTranslation } from "../../shared/resources/CometChatLocalizeNew";
import { useTheme } from "../../theme";
import { JSX } from "react";
import { NativeModules } from "react-native";
const { Proximity } = NativeModules;

const CometChatCalls = CallingPackage.CometChatCalls;

/** How long the call area must keep the same size before the Calls SDK is mounted into it. */
const CALL_AREA_SETTLE_MS = 150;

/**
 * Props for the CometChatOngoingCall component.
 *
 * @interface CometChatOngoingCallInterface
 */
export interface CometChatOngoingCallInterface {
  /** The session ID for the ongoing call */
  sessionID: string;
  /**
   * An instance of the CallSettingsBuilder used to configure the call.
   * This is typically built using CometChatCalls.CallSettingsBuilder.
   */
  callSettingsBuilder: typeof CometChatCalls.CallSettingsBuilder;
  /** Callback fired when an error occurs */
  onError?: (e: CometChat.CometChatException) => void;
  /**
   * Fired when this screen has decided the call is over and has shown its own ended state —
   * everyone else left, or the connection went away.
   *
   * For a host that OWNS the navigation to this screen, this is the hook to pop it. The screen
   * no longer depends on one being wired: it stops rendering the call and shows "Call Ended" on
   * its own either way (see the ended state below). Additive and optional, so no existing
   * integration changes behaviour.
   */
  onCallEnded?: () => void;
}

/**
 * CometChatOngoingCall component.
 *
 * This component handles the ongoing call session by generating a call token and
 * rendering the CometChatCalls component with the appropriate call settings and token.
 *
 * @param {CometChatOngoingCallInterface} props - Component configuration props.
 * @returns {JSX.Element} The rendered ongoing call component.
 */
export const CometChatOngoingCall = (props: CometChatOngoingCallInterface): JSX.Element => {
  const { callSettingsBuilder, onError, onCallEnded, sessionID } = props;

  const [callToken, setToken] = useState<string | undefined>(undefined);
  /**
   * Join by SESSION ID instead of by a freshly minted call token.
   *
   * Set when the Calls SDK is already holding a live signalling pre-join of this very call, in
   * which case naming the session by its id makes the mount PROMOTE that pre-join rather than
   * discard it and open a second connection. See `preparedSessionCanBePromoted` for the whole
   * argument, including what discarding it costs the other party.
   */
  const [joinBySessionId, setJoinBySessionId] = useState(false);
  /**
   * THE SCREEN'S OWN ENDED STATE, and the reason this is state and not just a ref.
   *
   * The first cut of this port borrowed Android's trigger but not the important half of its
   * design: its view model sets its OWN `OngoingCallUIState.Ended` and emits its OWN
   * `OngoingCallEvent.CallEnded`, so the screen comes down whether or not the host wired
   * anything. Ours only called the host's `onCallEnded`, and on device that reached nobody —
   * `CallingExtensionDecorator` builds its `OngoingCallListener` with `onCallEndButtonPressed`
   * and `onError` and NO `onCallEnded`, so the optional call was a no-op and the user stayed on
   * `CometChatCalls.Component`'s bare "The session has ended." (The same omission also killed
   * the SDK's own empty-roster mapping, which is guarded by `S.listener?.onCallEnded &&`.)
   *
   * So the dismissal is now unconditional: this flips, the Component stops being rendered, and
   * the Kit shows its own "Call Ended" in its place. Everything else — the host's listener, the
   * new `onCallEnded` prop, the decorator's dismissal event — is notification ON TOP of that,
   * not the mechanism.
   */
  const [callOver, setCallOver] = useState(false);
  // Build call settings once using the provided builder.
  const callSettings = useRef(callSettingsBuilder?.build());
  const theme = useTheme();
  const { t } = useCometChatTranslation();
  /**
   * The call this screen has already started joining.
   *
   * The mount effect re-runs whenever `onError` changes identity, which is EVERY RENDER for the
   * inline callback `CallingExtensionDecorator` passes, and the join is no longer a single
   * synchronous statement: it releases a session, waits for the teardown, then mints a token.
   * Re-entering that half-way through would release a session the first pass is still waiting
   * on and mint a second token for the same call. So the work is latched to run once per
   * session id, while the effect itself still re-registers its cleanup on every run.
   */
  const joinStarted = useRef<string | undefined>(undefined);
  /**
   * Whether this screen is still on screen.
   *
   * Tracked on its own mount-lifetime effect, NOT as a flag in the join effect's own cleanup:
   * React runs that cleanup before every re-run as well as on unmount, so a run-scoped flag
   * would read a re-render as an abandoned call and strand the join it is latched out of —
   * leaving the spinner up for ever. This one goes false only when the component really goes.
   */
  const isMounted = useRef(true);
  /** Whether this screen has already ended the call — Android's `is OngoingCallUIState.Ended`. */
  const callEnded = useRef(false);
  /**
   * The `onConnectionClosed` subscription's own unsubscriber.
   *
   * Held in a ref and released from the MOUNT-lifetime effect below, not from the join effect's
   * cleanup: that cleanup also runs before every re-run, and the join is latched to happen once,
   * so unsubscribing there would drop the subscription with nothing left to re-create it. We
   * have leaked subscriptions in this file's neighbours before; this one is attached once and
   * detached exactly once.
   */
  const connectionClosedSub = useRef<(() => void) | undefined>(undefined);

  useEffect(
    () => () => {
      isMounted.current = false;
      try {
        connectionClosedSub.current?.();
      } catch (e) {
        // Already gone. Unsubscribing must never be the thing that fails a teardown.
      }
      connectionClosedSub.current = undefined;
    },
    []
  );

  /**
   * THE CALL IS OVER AND NOTHING ELSE WILL SAY SO — port of Android's
   * `CometChatOngoingCallViewModel.onConnectionClosed` (v6.2.0, chatuikit-core).
   *
   * Without this, the other participant leaving a group call left this device parked on
   * `CometChatCalls.Component`'s own "The session has ended." with no in-app way off it: the SDK
   * wires the app's `onCallEnded` to `onSessionLeft` and to an empty `onParticipantListChanged`,
   * and a connection that closes without a session-left event hits neither. See
   * `connectionClosedEndsCall` for the decision and for why the joined-session check is only a
   * scope proxy.
   *
   * The exit is the app's OWN `onCallEnded`, read off the built call settings
   * (`getCallEventListener()`), rather than a new event of our own. That is deliberate: it is
   * the callback every consumer already wires its exit to — the sample app navigates back on it,
   * `CometChatIncomingCall` and `CometChatOutgoingCall` end the call and emit `ccCallEnded` with
   * their own `CometChat.Call` from inside it, and `CallingExtensionDecorator` dismisses the call
   * UI from it. So invoking it reaches every one of those paths, with the right call object,
   * without inventing a `ccCallEnded` payload this component has no `Call` to fill. It is
   * exactly what Android does by emitting the `OngoingCallEvent.CallEnded` its screen observes.
   */
  /**
   * THE CALL IS OVER. One exit, reached from both triggers below, idempotent.
   *
   * Order matters only in that the screen's own state goes first: that is the part that does not
   * depend on anybody, and it is what removes the SDK's dead "The session has ended." The three
   * notifications after it are best effort and each is wrapped, because a host handler that
   * throws must not stop the others running.
   */
  const endCall = (why: string) => {
    if (callEnded.current) return;
    callEnded.current = true;
    console.log("[CometChatOngoingCall] ending the call screen —", why, sessionID);
    // 1. Ours, unconditional: stop rendering the call and show "Call Ended".
    setCallOver(true);
    // 2. The host's own listener on the call settings, which the sample app and
    //    CometChatOutgoingCall navigate / dismiss from. Absent on some mounts, hence 1.
    try {
      callSettings.current?.getCallEventListener?.()?.onCallEnded?.();
    } catch (e) {
      console.log("[CometChatOngoingCall] onCallEnded handler threw", e);
    }
    // 3. The new prop, for a host that owns the navigation to this screen.
    try {
      onCallEnded?.();
    } catch (e) {
      console.log("[CometChatOngoingCall] onCallEnded prop threw", e);
    }
    // 4. The Kit's own "take the call UI down", which is how CallingExtensionDecorator mounted
    //    this screen in the first place (it shows and hides it with exactly this event). A
    //    no-op for every other mount, since nothing else is rendering that child.
    try {
      CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccShowOngoingCall, { child: null });
    } catch (e) {
      console.log("[CometChatOngoingCall] could not dismiss the call UI", e);
    }
  };

  /**
   * THE BACKSTOP: the connection went away — port of Android's
   * `CometChatOngoingCallViewModel.onConnectionClosed` (v6.2.0, chatuikit-core).
   *
   * Kept for what Android's comment actually describes — "the join failed (e.g. no network right
   * after the device woke) or the room went away" — which no roster change announces. Not
   * widened to stand in for a missing leave signal; see `connectionClosedEndsCall` for why the
   * joined-session check is only a scope proxy.
   */
  const endCallOnConnectionClosed = () => {
    let session: any;
    try {
      session = (CometChatCalls as any)?.getActiveSession?.();
    } catch (e) {
      // Unreadable: fall through and let the decision treat it as "no live session".
    }
    if (!connectionClosedEndsCall(session, { alreadyEnded: callEnded.current })) return;
    endCall("the connection closed");
  };

  /**
   * Start listening for the close, once, at the point the join is COMMITTED.
   *
   * Not at mount, and that ordering is the whole care required here: on the token path
   * `releasePreparedSessionForJoin` deliberately ends a stale prepared session and waits for
   * its `onConnectionClosed`. Subscribing before that would hand this screen its own teardown
   * and close the call it is in the middle of joining — the verified 1:1 answer flow would
   * break on the spot. So it is attached after the release has settled, or immediately on the
   * promote path, where nothing is released at all.
   */
  const watchForConnectionClosed = () => {
    if (connectionClosedSub.current) return;
    const calls = CometChatCalls as any;
    if (typeof calls?.addEventListener !== "function") return;
    try {
      const off = calls.addEventListener(CONNECTION_CLOSED_EVENT, endCallOnConnectionClosed);
      connectionClosedSub.current = typeof off === "function" ? off : undefined;
    } catch (e) {
      // An older bus, or no bus. The screen then behaves as it did before this port: it can
      // still be left by the in-call end button, it just cannot close itself on a stray close.
      console.log("[CometChatOngoingCall] could not listen for the connection to close", e);
    }
  };

  useEffect(() => {
    /**
     * Whether the work started below is still wanted: this screen is up, and it is still this
     * call it is joining. Checked after every await, because none of them could be interrupted
     * when this effect was wholly synchronous.
     */
    const stillJoining = () => isMounted.current && joinStarted.current === sessionID;

    /**
     * GIVE UP THE RINGING CALL'S PRE-JOINED SESSION BEFORE OPENING A SECOND ONE FOR IT.
     *
     * ## The P0 this prevents: answering a call auto-rejected it
     *
     * The callee taps Answer on the native ring, this screen mounts, and ~800ms later the app
     * drops back to the chat list while the CALLER's conversation logs "Call Rejected". The
     * throw, resolved against Metro's own bundle, is in Strophe's websocket handler:
     *
     *     TypeError: Cannot read property 'send' of null
     *         at _onOpen   // Strophe.serialize(...) -> this.socket.send(t), socket === null
     *
     * Its twin, seen on a run where the teardown got slightly further ahead: no throw at all,
     * and the call screen renders "The session has ended." with the Component never joining.
     * Same cause — `CometChatCalls.Component` subscribes to `onConnectionClosed` when it mounts
     * and shows that message on the first one it sees, so OUR teardown's close, arriving after
     * the mount, reads to it as its own session ending.
     *
     * TWO CONNECTIONS FOR ONE SESSION is the cause. With the voip package installed the call
     * was already PRE-JOINED while it rang (`connect(sessionId)`, signalling only), and an
     * ANSWERED ring deliberately KEEPS that session —
     * `CometChatVoipNotificationsImpl.releasePreparedSession` opens with
     * `if (e.reason === "answered") return;`, and only `endCallUI()`, which runs when the CALL
     * ends, releases it. So the session is still held when this screen mints a FRESH call token
     * below (every `generateToken()` mints a new one) and mounts `CometChatCalls.Component`
     * with it. That mount opens the second connection, and the SDK tears the first one down
     * from inside it: `connect()` resolves its ref by CALL TOKEN, the pre-join's token is a
     * different one, `isPreparedFor({ callToken })` is therefore false, and the mount runs
     * `discardForeignPrepare()` -> `leaveSession({ silent: true })` on the live connection it
     * is in the middle of replacing. The teardown nulls the socket the new `_onOpen` then
     * writes to. (Read off `@cometchat/calls-sdk-react-native@5.1.0`'s `dist/index.js`.)
     *
     * ## THREE CHEAPER SIGNALS WERE TRIED ON DEVICE AND ALL THREE RESOLVE TOO EARLY
     *
     *  1. A DELAY before mounting: 2500ms, still crashed 4/4. The mount is what STARTS the
     *     teardown, so delaying the mount delays the teardown with it.
     *  2. RELEASING FIRST and carrying straight on: still crashed. The teardown is asynchronous
     *     and `endSession()` drops its promise, so this bought only as much time as the token
     *     took — 125ms warm, peer connection closing 82ms in, `_onOpen` still null.
     *  3. WAITING FOR `getActiveSession()` TO CLEAR: it is not a connection-closed signal. It
     *     clears when the session state machine finishes (28ms and 81ms measured) while the
     *     connection stays up until `onConnectionClosed`, 485–700ms later in every run. On the
     *     run where it cleared in 81ms the crash was replaced by "The session has ended.",
     *     which is the same overlap wearing the other symptom.
     *
     * So the release AWAITS `onConnectionClosed` itself, which the SDK publishes only after
     * `await disconnect()` and with the bus's force flag — it cannot fire early by construction.
     * Await it before anything that could open a connection OR mount the Component, which is
     * why this sits before the token rather than just before the Component renders.
     *
     * ## Why this screen and not the incoming-call one
     *
     * Because this is the only screen both routes pass through. `CometChatIncomingCall` is
     * BYPASSED entirely by an app that navigates straight here from its own `onCallAccepted`
     * (which the masterapp does, and which is the shape the push packages document) — a guard
     * there would simply never run. `CometChatIncomingCall.joinAcceptedCall` mounts this
     * component too, so one guard covers both.
     *
     * REMOVE THE AWAIT OR THE GUARD AND THE CRASH RETURNS, every answered VoIP call, as an
     * auto-reject that looks like the callee declining. The release is itself guarded against
     * the only thing it could otherwise break — hanging up a call that is already live — in
     * `preparedSessionNeedsRelease`, which also explains why a LIVE session is never touched
     * here even though this effect re-runs on every render.
     */
    const generateCallToken = () =>
      // Fetch the logged-in user and generate a token for the ongoing call session.
      CometChat.getLoggedinUser()
      .then((user) => {
        if (!user) {
          throw new Error('No logged in user found');
        }

        const authToken = user.getAuthToken();
        console.log('[CometChatOngoingCall] Got auth token, generating call token...');

        return CometChatCalls.generateToken(sessionID, authToken);
      })
      .then((token: any) => {
        if (!stillJoining()) return;
        setToken(token.token);
      })
      .catch((rej: CometChat.CometChatException | Error) => {
        if (!stillJoining()) return;
        console.error('[CometChatOngoingCall] call token generation failed for', sessionID, rej);
        setToken(undefined);
        onError && onError(rej instanceof Error ?
          new CometChat.CometChatException({
            code: 'TOKEN_GENERATION_FAILED',
            message: rej.message
          }) : rej
        );
      });

    // Once per call, not once per render — see `joinStarted`. The release itself is idempotent,
    // but a second pass would start its own wait on a session the first pass is mid-teardown on
    // and mint a second token for the same call.
    if (joinStarted.current !== sessionID) {
      joinStarted.current = sessionID;

      /**
       * FIRST CHOICE: JOIN THE PRE-JOIN, do not throw it away.
       *
       * When the SDK is still holding a live signalling pre-join of this exact call, naming the
       * session by ID makes the mount adopt it — `matchesRef({ sessionId })` matches,
       * `awaitPreparedSession` returns `kind: "prepared"`, and the Component promotes that
       * connection with `joinMedia()` instead of opening a second one. No token to mint, no
       * teardown, and therefore nothing of the overlap above to avoid.
       *
       * This is also the ONLY route that does not break the CALLER, which is what forced it
       * over the release below. Releasing the pre-join of a 1:1 call is not a local act: the
       * core teardown takes `isPeerCall && !forceLeave` -> `endConference()` -> `conference.end()`,
       * which ends the room FOR EVERYONE, and no public lever passes `forceLeave`. Measured on
       * device: the caller's peer connection closed at the instant of the answer, its session
       * was destroyed (`CONFERENCE_DESTROYED`), and its conversation logged "Call Rejected" —
       * for a call the callee had just answered successfully. Promoting ends nothing, so the
       * caller's room survives and it learns of the answer the way it is already listening for,
       * from this side's `joinState` flip reaching it as `onParticipantJoined`.
       */
      let promote = false;
      try {
        promote = preparedSessionCanBePromoted(
          (CometChatCalls as any)?.getActiveSession?.(),
          sessionID
        );
      } catch (e) {
        // Unreadable session state: take the token path, which is what this screen always did.
        promote = false;
      }
      if (promote) {
        console.log(
          "[CometChatOngoingCall] joining the ring's prepared session by id (no token, no release)",
          sessionID
        );
        // Nothing is released on this path, so there is no teardown of our own to be confused
        // by and the watch can start immediately.
        watchForConnectionClosed();
        setJoinBySessionId(true);
        return () => {
          callSettings.current = null;
        };
      }

      // FALLBACK: there is no pre-join of this call to adopt — it is another call's, id-less,
      // cancelled, or absent. Then the mount WILL open a second connection and may tear a
      // stale prepare down from inside itself, which is the overlap documented above, so the
      // teardown is done here and waited out first.
      //
      // `releasePreparedSessionForJoin` never rejects: every read and every lever inside it is
      // already try/caught, because an answered call is not the moment to raise an exception.
      releasePreparedSessionForJoin(CometChatCalls, sessionID).then(
        ({ released, settled, waitedMs, via }) => {
          if (released) {
            // `via` is the first thing to read when this bug looks like it is back: only
            // "event" means the close was confirmed. "timeout" means we mounted into an
            // unfinished teardown, which is the pre-existing (crashing) behaviour, and "delay"
            // means the SDK gave us no event and an empirical wait was spent instead.
            console.log(
              "[CometChatOngoingCall] released the ring's prepared session before joining",
              sessionID,
              `connection closed: ${settled ? "confirmed" : "UNCONFIRMED"} after ${waitedMs}ms (via ${via})`
            );
          }
          // Gone while we waited: there is no screen left to join into, and the session has
          // already been given up, which is the correct end state for an abandoned call.
          if (!stillJoining()) return;
          // ONLY NOW. The release above deliberately provokes an `onConnectionClosed` of its
          // own and waits for it; watching any earlier would close this screen on that.
          watchForConnectionClosed();
          generateCallToken();
        }
      );
    }

    // Cleanup call settings on unmount.
    return () => {
      callSettings.current = null;
    };
  }, [sessionID, onError]);


  useEffect(() => {
    if (callToken) {
      Proximity?.setEnabled(true);
    }

    return () => {
      Proximity?.setEnabled(false);
    };
  }, [callToken]);

  // Size of the area the Calls SDK draws into, once it has stopped changing.
  const [callArea, setCallArea] = useState<{ width: number; height: number } | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  // The Calls SDK saves the size of its FIRST layout in a module-level variable and reuses it
  // for every later call in the app session. Mount it only after this area has settled — the
  // SafeAreaView below applies its padding a frame after the first layout — and hand it a box
  // of exactly that size, so the size it saves is the real one.
  const onCallAreaLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      setCallArea((prev) =>
        prev && prev.width === width && prev.height === height ? prev : { width, height }
      );
    }, CALL_AREA_SETTLE_MS);
  };

  // Keep the call inside the safe area: on RN 0.87 Android is edge-to-edge, and a full-screen
  // parent (the accepted CometChatIncomingCall, or the Modal of CometChatOutgoingCall) reaches
  // under the system bars. The native SafeAreaView pads only for the insets it overlaps.
  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{
        height: "100%",
        width: "100%",
        position: "relative",
        backgroundColor: theme.color.background1,
      }}
    >
      <View style={{ flex: 1 }} onLayout={onCallAreaLayout}>
        {/*
          EXACTLY ONE of `sessionId` / `callToken` may be passed — the SDK's own `AppProps` types
          them as a union and the mount reports "Provide either sessionId or callToken, not both."
          in its InfoView otherwise. `sessionId` adopts the pre-join of this call and is preferred
          whenever there is one (see the effect above); `callToken` is the path for everything
          else, and the only path for an app whose Calls SDK is not logged in, since a `sessionId`
          mount mints its own token.
        */}
        {/*
          THE CALL IS OVER: the Kit's own ended state, and the one part of the dismissal that
          depends on nothing being wired. Rendered INSTEAD of `CometChatCalls.Component`, which is
          what removes its bare "The session has ended." — the screen the user was stranded on.
          A host that owns the navigation pops it from the `onCallEnded` prop; until then this is
          what they see, and it says the same thing the call bubble will.
        */}
        {callOver ? (
          <View
            style={{
              justifyContent: "center",
              alignItems: "center",
              height: "100%",
              backgroundColor: theme.color.background1,
            }}
          >
            <Text style={{ color: theme.color.textSecondary }}>{t("CALL_ENDED")}</Text>
          </View>
        ) : (
          (callSettings.current && callArea && (joinBySessionId || callToken) && (
            <View style={{ width: callArea.width, height: callArea.height }}>
              {joinBySessionId ? (
                <CometChatCalls.Component callSettings={callSettings.current} sessionId={sessionID} />
              ) : (
                <CometChatCalls.Component callSettings={callSettings.current} callToken={callToken} />
              )}
            </View>
          )) || (
            <View
              style={{
                justifyContent: "center",
                alignItems: "center",
                height: "100%",
                backgroundColor: "transparent",
              }}
            >
              <ActivityIndicator size={"large"} color={theme.color.primary} />
            </View>
          )
        )}
      </View>
    </SafeAreaView>
  );
};
