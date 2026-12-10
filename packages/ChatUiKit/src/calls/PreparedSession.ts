/**
 * The signalling-only session a ringing call was pre-joined on, and the one place that decides
 * whether it is safe to give up — and WAITS for the connection to be properly closed.
 *
 * ## Why this exists
 *
 * With `@cometchat/push-notifications-voip-react-native` installed, a call that rings on this
 * device is PRE-JOINED while it rings: the package calls `CometChatCalls.connect(sessionId)`,
 * which joins the conference for signalling only — no microphone, no camera, no tracks — so
 * that an Answer is instant and the caller can be shown "Ringing…". When the ring ends the
 * package gives that session up again, with ONE deliberate exception: an ANSWERED ring keeps
 * it. Its `releasePreparedSession` opens with `if (e.reason === "answered") return;` and says
 * why — "the accept is waiting on exactly that retry" — and only `endCallUI()`, which runs when
 * the CALL ends, finally releases it.
 *
 * So at the moment the Kit's call screen mounts for an answered call, the Calls SDK still holds
 * a prepared session for that very call. `CometChatOngoingCall` then mints a FRESH call token
 * and mounts `CometChatCalls.Component` with it, and that is a SECOND connection for one
 * session. Two different symptoms come out of that one cause, both measured on device:
 *
 *  • the new connection's `_onOpen` writes to a socket the teardown has nulled —
 *    `TypeError: Cannot read property 'send' of null`; or
 *  • the teardown's `onConnectionClosed` lands AFTER the Component has mounted, and the
 *    Component treats it as its own session ending: it subscribes to that event on mount and
 *    renders **"The session has ended."** on receiving one
 *    (`AppReactNativeSDK`: `useEffect(() => eventBus.subscribe("onConnectionClosed", … "The
 *    session has ended." …), [])`).
 *
 * Both are the same overlap, and both are fixed by the same thing: do not mount until the
 * teardown's `onConnectionClosed` has already been received. See
 * {@link watchForConnectionClosed} for why that event and nothing else.
 *
 * ## THREE SIGNALS THAT DO NOT WORK, each disproven by measurement rather than argument
 *
 *  1. **A delay before mounting.** 2500ms, still crashed 4/4: the mount is what STARTS the
 *     teardown, so delaying the mount delays the teardown with it.
 *  2. **Releasing first and carrying straight on.** The teardown is asynchronous and the
 *     statics drop its promise, so this bought only as much time as the token took — 125ms on a
 *     warm emulator, with the peer connection closing 82ms in and `_onOpen` still finding a
 *     null socket.
 *  3. **Waiting for `getActiveSession()` to clear.** IT IS NOT A CONNECTION-CLOSED SIGNAL. It
 *     clears as soon as `resetAllStores()` runs at the end of the session state machine's
 *     teardown — measured at 28ms and 81ms on device — while the connection itself is not down
 *     until `onConnectionClosed`, which landed 485–700ms later in every run.
 *
 * The types are declared loosely and read defensively off `any`, for the same reason
 * `PNCallInfo.ts` mirrors the push payloads by hand and `CallingPackage.ts` requires the SDK
 * instead of importing it: the Calls SDK is an OPTIONAL peer (see package.json
 * `peerDependenciesMeta`) and its types are not resolvable from this package, so `tsc` cannot
 * be given the real `CallSession` even as an `import type`.
 */

/**
 * The parts of the Calls SDK's one session object this decision reads.
 *
 * All optional. A pre-5.1 Calls SDK has no prepared sessions at all and none of these methods,
 * and an unreadable session must degrade rather than throw — the user is either on a call or
 * about to be, and neither is a good moment to raise an exception.
 *
 * `leave()` is here for ONE decision only, and the distinction is worth keeping straight.
 * {@link releasePreparedSessionForJoin} does NOT use it: that one needs the CONNECTION closed
 * before a second one is opened, and `leave()`'s promise resolves on the state-machine teardown
 * instead — 81ms, long before the connection is closed — so awaiting it bought nothing the poll
 * did not, and it is one more way to reach the `isPeerCall` branch noted there. Its lever stays
 * `endSession()`.
 *
 * That same 81ms state-machine teardown is what {@link releaseSessionBeforeEndCall} needs for a
 * NON-peer session, because the thing it is racing reads nothing else — see that function. For a
 * PEER session `leave()` resolves before the phase moves at all, which is why
 * {@link endRingingCall} polls `endCall`'s guard after it instead of trusting the await. The static
 * `CometChatCalls.leaveSession()` cannot serve there: it returns `void`, having queued its work
 * behind the SDK's `sessionMutex`, so there is nothing to await.
 */
export interface ActiveSessionLike {
  /** Set only when the SDK prepared the session itself, via `connect(sessionId)`. */
  sessionId?: string | null;
  /**
   * `'idle' | 'preparing' | 'prepared' | 'joining' | 'joined'`, as
   * `CometChatCalls.getSessionState()` documents them. Typed as a loose string because this
   * union belongs to the optional peer.
   */
  getSessionState?(): string | undefined;
  /** True ONLY once the local user is actually in the call — never while merely prepared. */
  isSessionJoined?(): boolean;
  /**
   * `'prepared' | 'cancelled' | 'failed'` for the CURRENT prepare.
   *
   * Read only by {@link preparedSessionCanBePromoted}, and only to stay away from `'cancelled'`:
   * "Such a session refuses to join (CANCEL_CONNECT_DESIGN D5)", and a `sessionId` mount of one
   * reports "This session was cancelled; call connect() again to join it." instead of joining.
   */
  prepareStatus?: string;
  /**
   * The session object's AWAITABLE teardown — `session.leave(): Promise<void>` in
   * `@cometchat/calls-sdk-react-native@5.1.0`, documented there as "Same as the static
   * `leaveSession()`".
   *
   * Read by {@link releaseSessionBeforeEndCall} and by nothing else; see the note above.
   */
  leave?(): Promise<void>;
}

/** The `CometChatCalls` handle, as `CallingPackage` hands it over: present, or not. */
export interface CallsSdkLike {
  getActiveSession?(): ActiveSessionLike | null | undefined;
  endSession?(): void;
  /** Returns its own unsubscriber. The voip package subscribes to the same bus the same way. */
  addEventListener?(event: string, handler: () => void): (() => void) | undefined;
}

/**
 * The Calls SDK event that means the connection is really gone.
 *
 * The literal string, as both the SDK's own Component and the voip package's
 * `attachSessionListeners` spell it, rather than a constant off the optional peer.
 */
export const CONNECTION_CLOSED_EVENT = "onConnectionClosed";

/** How long to wait for that event before mounting anyway. */
export const CONNECTION_CLOSE_TIMEOUT_MS = 2000;
/**
 * How long to wait when the SDK offers no event to wait on. EMPIRICAL — see
 * {@link watchForConnectionClosed}.
 */
export const BLIND_TEARDOWN_DELAY_MS = 1200;

/** Timings, overridable so the tests do not have to spend them. */
export interface TeardownWaitOptions {
  timeoutMs?: number;
  blindDelayMs?: number;
}

/** How the wait ended. The single most useful thing in a device log for this bug. */
export type TeardownSignal =
  /** Nothing was released, so nothing was waited for. */
  | "none"
  /** `onConnectionClosed` arrived: the connection is closed. The only positive confirmation. */
  | "event"
  /** The event never came. Mounting anyway, which is the pre-existing behaviour. */
  | "timeout"
  /** No event to subscribe to; an empirical delay was spent instead. */
  | "delay";

/** What {@link releasePreparedSessionForJoin} did, in enough detail for a device log. */
export interface PreparedSessionRelease {
  /** Whether a prepared session was found and released. */
  released: boolean;
  /** Whether the close was CONFIRMED. True only for `via: "event"` (and for nothing-to-do). */
  settled: boolean;
  /** How long the wait took. The interesting number when a device log disagrees with a test. */
  waitedMs: number;
  via: TeardownSignal;
}

/**
 * The `sessionType` a pre-join must be given, for a call of this `callType`.
 *
 * ## Why a pre-join has to name its type at all
 *
 * A prepare's `sessionSettings` are FROZEN at `connect()` — it is the only configuration point a
 * prepared session has, and the voip package's own `prepareSettings` says why in one line: "the
 * app's own connect() at answer time gets this session back with its settings ignored. Without
 * the type, an audio call joins as video."
 *
 * That is not merely advice. On the promote path the SDK hands the Component the PREPARE's
 * settings and not the mount's: `awaitPreparedSession` returns `{ settings: session.settings }`,
 * the mount resolves to `{ kind: "prepared", settings: e.settings }`, and the props it was given
 * go through `hasIgnorableSettings()` — a function whose name is the whole answer. So a
 * `callSettings` built with `setIsAudioOnlyCall(true)` CANNOT correct a session prepared as
 * video; the session's own type wins. An untyped pre-join that is later promoted therefore runs
 * the call as VIDEO, camera and all.
 *
 * That is exactly the regression promoting introduced on the CALLER. Before it, an untyped
 * pre-join was harmless because that session was discarded and the real call came from a fresh
 * token carrying the Kit's own `setIsAudioOnlyCall`. Once the pre-join became the call, the
 * omitted type became the call's type — audio calls ran as video with the camera live.
 *
 * ## WHERE it has to be passed is not where it looks like it should go
 *
 * On the caller it must go to `initiateCall`, as `sessionSettings`, because THAT is what
 * prepares the caller's session (`beginPrepareWithTokenGeneration(sessionId,
 * normalizeSessionSettings(sessionSettings), …)`). A later `connect(sessionId, { sessionType })`
 * is too late and silently so: it short-circuits on an already-active session of the same id —
 * `if (phase !== "joining" && phase !== "joined" && session.sessionId === id &&
 * session.isSessionActive()) return settledSession(await session.settled)` — returning before
 * any prepare and discarding the settings. Passing it there was measured on device as having no
 * effect at all, with the probe confirming `"VOICE"` went in.
 *
 * The CALLEE is correct for a structural reason, not a lucky one: it never calls `initiateCall`,
 * so the voip package's `connect()` really is the prepare, and its `sessionType` lands. The
 * asymmetry is about the ROLE, not about `isPeerCall` (which has no media consumer) and not
 * about the platform.
 *
 * ## The mapping is the voip package's, deliberately character for character
 *
 * `String(callType ?? "video").toLowerCase().includes("video") ? "VIDEO" : "VOICE"`, from
 * `CometChatVoipNotificationsImpl.prepareSettings`. Both ends of one call must agree, so this is
 * the one place where copying rather than inventing is the point — including the default: a call
 * naming no type is treated as VIDEO, which is what both native SDKs do ("a call naming no type
 * is treated as video").
 */
export const sessionTypeForCallType = (callType?: string): "VIDEO" | "VOICE" =>
  String(callType ?? "video")
    .toLowerCase()
    .includes("video")
    ? "VIDEO"
    : "VOICE";

/**
 * Whether the session the SDK currently holds is a PREPARED pre-join of `sessionId` that must
 * be given up before a second connection is opened for the same call.
 *
 * The whole decision, in one pure function of (the SDK's session, the call being joined), so it
 * can be asserted without mounting a component that needs native modules Jest has no bindings
 * for — the same reason `ringEndClosesIncomingCall` lives in `PNCallInfo.ts` rather than in
 * `CometChatIncomingCall`.
 *
 * ## It must never be true of a live call
 *
 * This is the guard that matters, and it is NOT invented here: it is the shape the voip
 * package's own `releasePreparedSession` uses, which bails out on
 * `getActiveSession()?.isSessionJoined?.()` and records that Android guards identically in
 * `RingHooks.onRingStopped` (`ownedSessionId() == sessionId && !sdk.isSessionJoined()`). The
 * reason is that `getActiveSession()` is the SDK's ONE session object and describes a
 * signalling-only prepare exactly as it describes a joined call, so releasing without asking
 * hangs up the call the user is on. The same screen is reachable with a session already joined
 * with media — `CometChatOutgoingCall` and `CometChatIncomingCall` both render it after the
 * call connects, and its own mount effect re-runs whenever `onError` changes identity, which it
 * does on every render for the inline callback `CallingExtensionDecorator` passes.
 *
 * `isSessionJoined()` IS false for a signalling-only pre-join, and that was verified against
 * the shipped SDK rather than assumed — the pre-join logs itself as "joined … without media",
 * which reads alarmingly like the opposite. In `@cometchat/calls-sdk-react-native@5.1.0` it is
 * `isSessionJoined() { return this.getSessionState() === 'joined' }`, and a pre-join sits in the
 * phase `'prepared'`, documented there as "conference joined in prepared state: invisible to
 * others, no tracks, no `onSessionJoined` yet". So the voip package's guard holds as written.
 *
 * ## Why the phase is read as well
 *
 * `!isSessionJoined()` is true of two states that are not a prepare: `'joining'` — a direct
 * join of this very call, in flight — and `'idle'`. Releasing a join in flight would abort the
 * call this screen exists to show, and the mount effect CAN re-run mid-join (see the inline
 * `onError` above). The voip package never faces this, because it only ever prepares and never
 * joins; the Kit does, because `CometChatCalls.Component`'s join is a direct one. So the phase
 * is narrowed to `'preparing' | 'prepared'`, which is exactly what this Kit's other release
 * already does — `CometChatOutgoingCall.releasePreparedSession` tests the same two states off
 * the same getter. An SDK too old to answer (the method is absent) leaves the decision to
 * `isSessionJoined()` alone, which on such a build can only be describing a direct join.
 *
 * ## Another call's prepare is left alone
 *
 * A prepare for a DIFFERENT session is a SECOND call ringing over this one, pre-joined by the
 * voip package and still ringing. It is not ours to end: the package owns its lifecycle, and
 * taking it away costs that caller's "Ringing…". An id-less prepare is treated as ours, which
 * mirrors `holdsPreparedSession` in the voip package ("answers true for an id-less session
 * whatever id it is handed"); the SDK records an id only for a prepare it made itself, so a
 * prepared session without one cannot be a ringing call's pre-join.
 */
export const preparedSessionNeedsRelease = (
  session: ActiveSessionLike | null | undefined,
  sessionId: string | undefined
): boolean => {
  // No session at all: the prepare timed out, the voip package is not installed, or the SDK
  // never had one. Nothing to release, and the caller must not log as though there were.
  if (!session) return false;
  // No call to join. `CometChatOngoingCall` can be mounted without a session id — the
  // masterapp's own screen recovers one from the active call when its route param is missing —
  // and a mount that cannot name its call never opens a second connection, because
  // `generateToken` has nothing to mint for. So there is no collision to prevent, and ending a
  // session on the strength of it would be a gratuitous teardown of a ring in progress.
  if (!sessionId) return false;
  // A LIVE call. Never, under any other condition — see above.
  if (session.isSessionJoined?.() === true) return false;
  const state = session.getSessionState?.();
  if (state !== undefined && state !== "preparing" && state !== "prepared") return false;
  const owned = session.sessionId;
  if (owned && owned !== sessionId) return false;
  return true;
};

/**
 * Whether an `onCallEnded` from the Calls SDK is a REAL ending, or the SDK's 1:1 rule misfiring
 * on a group call.
 *
 * ## The SDK conflates two different things in one callback
 *
 * `CometChatCalls.Component` subscribes the app's `listener.onCallEnded` to TWO events:
 *
 *     S.listener?.onCallEnded && (
 *       addEventListener(`onSessionLeft`, S.listener.onCallEnded),
 *       addEventListener(`onParticipantListChanged`, (e) => { e.length === 0 && S.listener.onCallEnded() }))
 *
 * The first is a real ending — this device's session is gone. The second is the EMPTY ROSTER,
 * which means "the call is over" only for a 1:1 call. For a group or a meeting the local user
 * stays in the room waiting for others, and ending their call is taking away a session they are
 * entitled to. There is nothing in the callback to tell the two apart, so every handler on
 * `onCallEnded` inherits the conflation.
 *
 * ## It cost a group call its session, and this is the measured chain
 *
 * Device trace, group call started on this device, remote joins then leaves:
 *
 *     onParticipantLeft "ios"        17:14:58.631
 *     onParticipantListChanged []    17:14:58.631   <- roster empties
 *     onSessionLeft                  17:14:58.665   <- 34ms later: WE left
 *     onConnectionClosed             17:14:58.713
 *
 * with `conference.destroyed` / `CONFERENCE_FAILED` / `end_conference` nowhere in the log, so
 * nothing was destroyed upstream. The 34ms is a JS hop: the empty roster reached
 * `listener.onCallEnded`, which in `CometChatOutgoingCall` is
 * `onCallEnded: () => { CometChatCalls.endSession(); … }` — and that leaves the room.
 *
 * ## Which also explains start-vs-join, exactly
 *
 * The mapping above is GATED on `S.listener?.onCallEnded` existing. The START path mounts
 * `CometChatOutgoingCall`, whose listener has always had `onCallEnded`, so the initiator gets
 * the empty-roster subscription and leaves. The JOIN path mounts through
 * `CallingExtensionDecorator`, whose listener had only `onCallEndButtonPressed` and `onError`,
 * so for a joiner the mapping was never subscribed and the empty roster did nothing. Two passes
 * of the same session, identical at every observable point, one leaving and one not — because
 * of which listener was attached. (And a successful `leaveSession()` ends with
 * `resetAllStores()`, which is why the first teardown appears to "fix" the second pass.)
 *
 * So the guard: for a call that is NOT 1:1, an `onCallEnded` arriving while this device's
 * session is STILL JOINED is the roster rule misfiring, and must be ignored. A real ending
 * cannot look like that — `onSessionLeft` is published from the conference having been left, by
 * which point the session is no longer joined.
 *
 * `isOneToOne` defaults to "act as before": `undefined` means a caller that does not know, and
 * silently changing behaviour for them would be worse than the bug. Only an explicit `false`
 * engages the guard.
 */
export const callEndedIsRealEnding = (
  session: ActiveSessionLike | null | undefined,
  state?: {
    /** `false` for a group / meeting call. `undefined` keeps the pre-existing behaviour. */
    isOneToOne?: boolean;
  }
): boolean => {
  if (state?.isOneToOne !== false) return true;
  return session?.isSessionJoined?.() !== true;
};

/**
 * Whether an `onConnectionClosed` means THIS call screen is over and must come down.
 *
 * ## The symptom this exists for
 *
 * A group call with two devices; the other one leaves; this one is left sitting on a bare
 * **"The session has ended."** with no way out of it. That message is painted by
 * `CometChatCalls.Component` from its own `onConnectionClosed` subscription, and the Kit was
 * never told anything at all — no `onUserLeft`, no `onCallEnded`, nothing to navigate on.
 *
 * It is not told because the SDK does not wire that event to the app's listener. It wires
 * `listener.onCallEnded` to `onSessionLeft` and to `onParticipantListChanged` with an empty
 * roster — and a connection that closes without a session-left event hits neither. Android has
 * the same gap and closed it in `CometChatOngoingCallViewModel.onConnectionClosed` (v6.2.0),
 * whose comment is this symptom verbatim: "The connection to the call closed without a
 * session-left event: the join failed (e.g. no network right after the device woke) or the room
 * went away. The call is over for this screen, as on Flutter; without this it stayed on 'The
 * session has ended.' with nothing to close it." Flutter does the same; RN was the only platform
 * that did not.
 *
 * This is the decision half of that port, kept pure so it can be asserted without mounting a
 * component that needs native modules — the same split, for the same reason, as
 * `ringEndClosesIncomingCall` in `PNCallInfo.ts`.
 *
 * ## It reacts to a call ENDING. It does not decide WHEN a call should end.
 *
 * That distinction is the whole architecture, and getting it wrong once cost a group call its
 * session. The requirement:
 *
 *  • **group / meeting** — a remote leaving changes NOTHING for the local user. They stay in the
 *    room, waiting for others; the call ends when they leave it.
 *  • **1:1** — the call ends for both when either side leaves.
 *
 * Android implements neither in the Kit. Its view model does nothing at all on roster changes
 * ("No action required per design" on `onParticipantListChanged`; `onParticipantLeft` only emits
 * an informational `UserLeft`). Both behaviours come from ONE flag on the session settings —
 * `setPeerCall(callWorkFlow == CallWorkFlow.DEFAULT)` — because the Calls SDK itself leaves the
 * room when a PEER call's roster empties (`onUserLeft -> isPeerCall && participants.length === 0
 * -> leaveSession()`), and a meeting, unflagged, never does. The Kit only ever reacts to the
 * session having ended, which is what this and `onSessionLeft` are for.
 *
 * RN lands in the same place by three different routes, and it is worth knowing which is which:
 *
 *  • **group / meeting** — the Kit no longer ends it, but THE SESSION IS STILL BEING TORN DOWN
 *    UPSTREAM when the last remote leaves. Measured on device: the remote left and this side's
 *    connection closed within a second, with no network event in the window. An earlier reading
 *    of this file claimed a group leave "cannot" close the connection because the auto-leave is
 *    gated on `isPeerCall` and a group join cannot be flagged. That claim is DISPROVEN, and the
 *    gating argument was incomplete in two ways: it only ever applied to the device that STAYS,
 *    and the flag can be inherited rather than set — see the note below. (Separately, the only
 *    thing that ends a call you are alone in by design is the SDK's idle timeout: a 60s prompt
 *    and a countdown.)
 *  • **1:1, answered ring (callee)** — correct already, through the SDK: the voip package's
 *    pre-join sets `isPeerCall: true` (`prepareSettings`, from `receiverType === "user"`), so
 *    the SDK leaves the room when the caller goes, and this is what then closes the screen.
 *  • **1:1, caller** — correct too, by the same flag. A Kit-placed 1:1 prepares its session
 *    through `initiateCall` with `isPeerCall: true` (`CallInitiationUtils.sessionSettingsFor`),
 *    which is Android's position (`setPeerCall(true)` on the prepare, and
 *    `setPeerCall(callWorkFlow == CallWorkFlow.DEFAULT)` on the join). It has to be set there and
 *    not at `connect()` or at the call screen's mount: `connect()` short-circuits on the session
 *    `initiateCall` already prepared and discards its settings, and a promoted session runs on the
 *    prepare's frozen settings. Proven on device: with the flag a caller's cancel, after the
 *    callee has pre-joined, cleared the callee's ring in 1.4-3.5s (28-38s, the local ring expiry,
 *    without it); answer worked; hang-up ended the call for both sides, which is right for a 1:1.
 *    An earlier version of this note called the 1:1 caller "the gap" and kept the flag off on
 *    purpose — see the next section for why that reasoning was overtaken.
 *
 *    The cost is real and bounded: every release of the caller's prepared session is now an
 *    `endConference()`, i.e. it ends the room for everyone. On cancel, failure and ring timeout
 *    that is exactly what is wanted. On ANSWER it would be fatal, and is avoided because the
 *    caller never releases on that path — `CometChatOutgoingCall` hands over without releasing
 *    and `CometChatOngoingCall` promotes ({@link preparedSessionCanBePromoted}). The one route
 *    left exposed is a refused promote on the CALLER falling back to
 *    {@link releasePreparedSessionForJoin}, which would now end the room the callee just joined.
 *    Not observed; it is the first thing to check if a caller's answered call ever dies at the
 *    instant of the answer.
 *
 *    A caller that reaches `CometChatOutgoingCall` WITHOUT `initiateCall` (an app's own call
 *    object) still prepares unflagged in `connectForRinging`, and keeps the old behaviour.
 *
 * ## `endCall()` IS NOT AN ESCAPE HATCH FROM `endConference()`. Checked; it wraps it.
 *
 * Android gets away with flagging its caller's prepare because its Kit never calls
 * `leaveSession()` at all — cancel and unanswered both go through
 * `CometChatCalls.endCall(sessionId, status)`. Porting that shape to RN looks like it would make
 * the `endConference` branch unreachable and the flag safe. It would not, because in
 * `@cometchat/calls-sdk-react-native@5.1.0` `endCall` is built ON `leaveSession`:
 *
 *     static async endCall(e, S = `rejected`) { …
 *       if (this.getActiveSession()?.sessionId === e) {
 *         let e = announceCallEnded(S);
 *         if ((this.leaveSession(), e)) return { data: void 0, error: null }; }
 *       … PUT calls/{id} { status } … }
 *
 * `this.leaveSession()` runs unconditionally once the active session is the one being ended, so
 * it reaches `isPeerCall && !forceLeave -> endConference()` by the same route `endSession()`
 * does. Swapping one lever for the other changes nothing but the spelling.
 *
 * Two useful facts fell out of reading it, both the opposite of what was assumed. `endCall` DOES
 * release the local prepared session (through that `leaveSession`), so switching to it would not
 * reintroduce the five-minute `prepareTimeout` corpse that `releasePreparedSession` exists to
 * avoid (RN-BUG-15) — that objection is answered. And `announceCallEnded` only posts a
 * `cc-calls-internal-event` conference message, which the SDK's own
 * `onEndpointMessageReceived` ignores, so it is not a substitute for the end either.
 *
 * The conclusion drawn from this — "there is no public route out of a 1:1 call that avoids the
 * `endConference` branch, so keep the flag off on the caller" — was right about the mechanism and
 * wrong about the goal. For a ringing caller, ending the conference is not collateral damage; it
 * is how the callee learns the call is over. The Kit's caller leaves as a PREPARED remote, and the
 * SDK publishes nothing for one (see {@link releaseSessionBeforeEndCall}), so short of the
 * `cancelled` push the ring has no other prompt signal. The flag is therefore ON for a 1:1 caller
 * (see the bullet above), and the one path where the branch would be wrong — releasing on answer —
 * is one the caller does not take. The one-condition SDK fix on
 * {@link preparedSessionCanBePromoted} (never take that branch for a merely prepared session) is
 * still worth asking for: it would remove the exposure on a refused promote, though it would also
 * need the SDK to give a cancel some other way to end the room.
 *
 * ## `isPeerCall` CAN BE INHERITED, which is the leading explanation for the group teardown
 *
 * The flag lives in the SDK's config store, and **a direct join never resets that store.** The
 * only three `resetAllStores()` call sites are: the end of a successful `leaveSession()`, a
 * prepare whose connection failed, and `runOwnedPrepare`'s `configure` — i.e. the PREPARE path.
 * A token mount takes none of them: the Component's inner `useLayoutEffect` simply calls
 * `updateConfig(e.sessionSettings)`, merging the mount's settings over whatever was already
 * there (`beginPrepare({ intent: "join" })` is called with no `configure`).
 *
 * So a device that was in a 1:1 call earlier — where the voip package's pre-join sets
 * `isPeerCall: true` — can still be carrying that flag when it later joins a GROUP call by
 * token, because the group join cannot clear what it cannot set. That device's group session is
 * then a peer session, and its leave runs
 * `onUserLeft -> isPeerCall && participants.length === 0 -> leaveSession() -> endConference()`,
 * destroying the room for everyone who stayed. Which is exactly the measured symptom, on exactly
 * the device that had been the 1:1 callee all along.
 *
 * Since the 1:1 CALLER's prepare is now flagged too (`CallInitiationUtils.sessionSettingsFor`),
 * the same inheritance can reach a device that PLACED a 1:1 call and later joins a group by
 * token. Nothing new in kind, but it widens who can carry the flag — worth checking first if the
 * group teardown reappears on a former caller.
 *
 * It needs one more thing to persist, and that too is already documented above: `endConference()`
 * RETURNS before `resetAllStores()`, so a peer-call leave that takes the branch leaves the flag
 * in place. Normally the server's `CONFERENCE_DESTROYED` echo comes back, reaches
 * `leaveSession({ forceLeave: true })` and does reset it — but when `end()` is refused (the
 * backend not advertising the component, or a non-moderator) nothing comes back, nothing resets,
 * and the flag is stuck for the life of the process.
 *
 * NOT PROVEN, and one observation argues against it being the whole story: REJOINING the same
 * group session behaves correctly — the user stays when the remote leaves — and only the FIRST
 * join fails. An inherited flag on the LEAVER would destroy the room on both passes, so it
 * cannot by itself explain a first-join-only failure. What differs on the first join is that
 * this device started the call, so a prepared session from `initiateCall` exists and the mount
 * either promotes or DISCARDS it; a rejoin holds no prepare and is a clean token join. That
 * prepare/discard cycle is the stronger suspect, and it is this device's own teardown rather
 * than a destroyed room.
 *
 * One thing the silent flag already rules out: `discardForeignPrepare` passes `{ silent: true }`,
 * and `disconnect` publishes `onConnectionClosed` only when NOT silent
 * (`S.silent || eventBus.publish(...)`). So the close that was measured cannot have come from
 * that discard — it was either a non-silent local `leaveSession()` or the server's
 * `CONFERENCE_DESTROYED` echo. The probes at the two call sites below exist to tell those apart.
 *
 * ## `alreadyEnded` is Android's guard, and it is load-bearing
 *
 * Android opens with `if (mutableUiState.value is OngoingCallUIState.Ended) return`. Ours must do
 * the same or a second close re-runs the exit: a duplicate `onCallEnded`, a duplicate
 * `ccCallEnded`, and a second navigation away from a screen that has already gone.
 *
 * ## The joined-session check is a SCOPE PROXY, not real scoping
 *
 * `onConnectionClosed` carries no payload and no session id — both publishers send
 * `publish({ type })` — so there is no way to tell whose connection closed, and no scoped
 * variant exists. What can be checked is whether THIS device still has a joined session: if it
 * does, the call is still running and the close cannot have been ours, so it is ignored. That
 * holds because every route to this event tears the local session down FIRST —
 * `_leaveSession` sets the phase to `left` before it awaits `disconnect()`, and
 * `abortPendingJoin()` only publishes when the phase is already `idle`/`left` — so a close that
 * really is ours always arrives with no joined session to find. It cannot suppress a real
 * ending, and it does protect a live call from a stray close.
 *
 * The residual exposure is a close arriving while this screen is joining rather than joined (a
 * late teardown from a previous call, a ring the voip package gave up on). The call site narrows
 * that by not subscribing until the join is actually committed — in particular not while
 * {@link releasePreparedSessionForJoin} is deliberately causing a close of its own.
 */
export const connectionClosedEndsCall = (
  session: ActiveSessionLike | null | undefined,
  state?: {
    /** This screen has already ended the call — Android's `is OngoingCallUIState.Ended`. */
    alreadyEnded?: boolean;
  }
): boolean => {
  if (state?.alreadyEnded) return false;
  if (session?.isSessionJoined?.() === true) return false;
  return true;
};

/**
 * Whether this prepare can be JOINED rather than thrown away — the better answer, when it
 * applies.
 *
 * ## Promote, do not discard
 *
 * `CometChatCalls.Component` takes `sessionId` OR `callToken`, and the SDK's own types spell out
 * that they are not interchangeable: "by session ID when they know it … every `generateToken()`
 * mints a *fresh* token for the same session, so the session ID is the stable identity and the
 * token is the fallback". Mounted with a FRESH TOKEN the mount cannot recognise the pre-join as
 * its own — `matchesRef` compares `session.callToken` — so it discards it and opens a second
 * connection, which is the entire bug this file exists for. Mounted with the SESSION ID it
 * matches, `awaitPreparedSession` returns `kind: "prepared"`, and the Component PROMOTES the
 * existing prepare: `startSession()` -> `joinMedia()` on the connection that is already open.
 *
 * So there is no second connection, nothing to tear down, and nothing to wait for. Everything
 * {@link releasePreparedSessionForJoin} does is then unnecessary — it is the fallback for the
 * cases below, not the preferred path.
 *
 * ## Why this matters to the OTHER party, which is what forced it
 *
 * Releasing the pre-join at all is not a local act on a 1:1 call. The core teardown opens
 * `if (shouldEndSession || isPeerCall && !forceLeave) { if (conference && conferenceJoined)
 * { endConference(); return } }`, `endConference()` is `conference.end()` — an `<end_conference>`
 * stanza that ends the room FOR EVERYONE — and no public lever passes `forceLeave`
 * (`endSession()`, `leaveSession()` and `session.leave()` all call it with no options, and the
 * SDK's own `discardForeignPrepare` passes only `{ silent: true }`, which that branch returns
 * before ever using). The callee's ring pre-join sets `isPeerCall: true` for a 1:1
 * (`CometChatVoipNotificationsImpl.prepareSettings`, where `isPeerCall` is
 * `receiverType === "user"`) and `conferenceJoined` is true for a prepare, so BOTH guards hold:
 * every release of an answered ring's pre-join destroyed the CALLER's conference. Measured — the
 * caller's peer connection closed at the instant of the answer, its whole session was torn down
 * by `CONFERENCE_DESTROYED -> leaveSession({ forceLeave: true })`, and its conversation logged
 * "Call Rejected". The 1111ms that release took on the callee was that server round trip, not a
 * local disconnect.
 *
 * Promoting never ends anything, so it is the only route that leaves the caller's room standing
 * — and with it standing the caller gets `onParticipantJoined` from the callee's `joinState`
 * flip, force-emitted to a prepared client, which is the event `CometChatOutgoingCall` is
 * already subscribed to.
 *
 * ## When it does not apply
 *
 * All three conditions are required, and each is a documented refusal if ignored:
 *  • a LIVE prepare for this call — {@link preparedSessionNeedsRelease}, which already means
 *    "preparing or prepared, not joined, not joining, not another call's";
 *  • the session's own id EQUALS this one. `matchesRef({ sessionId })` compares
 *    `session.sessionId`, which the SDK sets only for a prepare it made itself, so an id-less
 *    prepare cannot be matched by id and must take the token path;
 *  • the prepare is not `cancelled` — see {@link ActiveSessionLike.prepareStatus}.
 *
 * The `sessionId` mount mints its own token and so needs a logged-in Calls SDK user. That is
 * self-satisfying here: a prepare exists only because `connect()` succeeded, and `connect()`
 * requires exactly that login (`ERROR_USER_NOT_LOGGED_IN` otherwise).
 */
export const preparedSessionCanBePromoted = (
  session: ActiveSessionLike | null | undefined,
  sessionId: string | undefined
): boolean => {
  if (!preparedSessionNeedsRelease(session, sessionId)) return false;
  if (!session?.sessionId || session.sessionId !== sessionId) return false;
  if (session.prepareStatus === "cancelled") return false;
  return true;
};

/**
 * Start listening for `onConnectionClosed` NOW, and hand back a promise that resolves when it
 * arrives (or when the wait gives up).
 *
 * ## Why this event, and why subscribing first is part of the contract
 *
 * `onConnectionClosed` is the SDK's only honest "the connection is down" signal, and it is
 * honest BY CONSTRUCTION rather than by observation. The connection store publishes it after
 * the socket has actually closed and with the bus's force flag, so it is delivered even once
 * emitting has been stopped:
 *
 *     eventBus.publish({ type: INTERNAL_EVENTS.connectionWillClose }), eventBus.stopEmitting(),
 *     await tryCatch(C.disconnect(), disconnectTimeoutMs(w)),
 *     S.silent || eventBus.publish({ type: … onConnectionClosed }, true)
 *
 * The `await` is the whole point: unlike `getActiveSession()` clearing, this cannot run early.
 * (It IS suppressed for a `silent` teardown — which is what the SDK's own
 * `discardForeignPrepare` uses, and why the mount's internal discard never announced itself.
 * The release here is not silent.)
 *
 * The subscription has to exist BEFORE the lever is pulled, because the teardown can complete
 * inside the same tick and an event published to nobody is simply gone — the bus keeps no
 * backlog (`publish` walks `actionListenersMap.get(type)` and returns). So this is a separate
 * function from the release: the release subscribes, then ends the session, then awaits.
 *
 * ## The event is GLOBAL and carries no session id
 *
 * Both publishers send it with no payload at all (`publish({ type })`, not
 * `publish({ type, payload })`), so the handler is invoked with no arguments: there is nothing
 * to match against `sessionId`, and no scoped variant exists. A second session closing during
 * the wait would therefore resolve it early. Nothing in the SDK can distinguish the two, so
 * rather than pretend otherwise: the subscription is opened immediately before this device's own
 * lever and closed immediately after, usually a few hundred milliseconds, and the only way to
 * catch a foreign close is for another session to end inside that window. The cost if it
 * happens is the pre-existing overlap, i.e. exactly what this guards and no worse. The same
 * global-ness is why the Component's own subscription is a hazard in the other direction — ANY
 * later close blanks it with "The session has ended." — and why consuming our teardown's event
 * before it mounts is the fix for both symptoms.
 *
 * ## When there is no event to wait on
 *
 * An SDK without `addEventListener`, or one that throws from it, leaves no signal at all. The
 * fallback is an EMPIRICAL DELAY, and it is empirical on purpose: {@link BLIND_TEARDOWN_DELAY_MS}
 * is 1200ms because that is the gap in the one configuration that has ever connected on device
 * (release at 11.445, mount at 12.648), and every observed close has landed within 485–700ms of
 * the release, so 1200ms clears the measured range with margin. It is a number, not a signal,
 * and it is used only when the SDK offers no signal — it is reported as `via: "delay"` so a
 * device log never shows a guess dressed up as a confirmation.
 */
export const watchForConnectionClosed = (
  calls: CallsSdkLike | null | undefined,
  options: TeardownWaitOptions = {}
): { closed: Promise<Omit<PreparedSessionRelease, "released">>; stop: () => void } => {
  const timeoutMs = options.timeoutMs ?? CONNECTION_CLOSE_TIMEOUT_MS;
  const blindDelayMs = options.blindDelayMs ?? BLIND_TEARDOWN_DELAY_MS;
  const startedAt = Date.now();

  let finish: (via: TeardownSignal) => void = () => {};
  // Built first so `finish` is assigned before anything can call it: the executor runs
  // synchronously, and the subscription below can fire within the same tick.
  const closed = new Promise<Omit<PreparedSessionRelease, "released">>((resolve) => {
    finish = (via) => resolve({ settled: via === "event", waitedMs: Date.now() - startedAt, via });
  });

  let done = false;
  let unsubscribe: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const settle = (via: TeardownSignal) => {
    if (done) return;
    done = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    try {
      unsubscribe?.();
    } catch (e) {
      // Already gone. Unsubscribing must never be the thing that fails a call.
    }
    unsubscribe = undefined;
    finish(via);
  };

  let subscribed = false;
  try {
    if (typeof calls?.addEventListener === "function") {
      const off = calls.addEventListener(CONNECTION_CLOSED_EVENT, () => settle("event"));
      subscribed = true;
      // Older bus versions hand back nothing. Then the handler stays attached for the process,
      // which is why `done` latches: a later close must not resolve an already-settled wait.
      if (typeof off === "function") unsubscribe = off;
    }
  } catch (e) {
    console.log("[CometChatOngoingCall] could not listen for the connection to close", e);
    subscribed = false;
  }

  if (!done) {
    timer = setTimeout(
      () => settle(subscribed ? "timeout" : "delay"),
      subscribed ? timeoutMs : blindDelayMs
    );
  }

  return { closed, stop: () => settle("timeout") };
};

/**
 * Give up a prepared pre-join of `sessionId` if that is what the SDK is holding, and resolve
 * only once its connection has actually closed.
 *
 * AWAIT THIS BEFORE OPENING A SECOND CONNECTION FOR THE SAME CALL — and before mounting
 * `CometChatCalls.Component` at all, which subscribes to the same close event and renders "The
 * session has ended." if it sees ours. Resolving early is the whole bug; three signals that
 * resolve too early are listed at the top of this file.
 *
 * Idempotent: once released the session is `'idle'`, and once the Component has joined it is
 * `'joining'` then `'joined'` — all three are refused by {@link preparedSessionNeedsRelease}, so
 * a repeat call releases nothing and waits for nothing. (The call site latches as well, so a
 * re-render does not even reach here — belt and braces, because only one of the two can be read
 * from this file.)
 *
 * ## The lever is `endSession()`
 *
 * It is what this Kit reaches for everywhere else it ends a session
 * (`CometChatIncomingCall.hangUpLiveCall`, both `OngoingCallListener.onCallEnded`s) and the one
 * the fix was proven with on device. `session.leave()` was tried and dropped: see
 * {@link ActiveSessionLike}.
 *
 * Note one latent hazard neither lever can avoid through the public API. The core teardown
 * begins `if (shouldEndSession || isPeerCall && !forceLeave) { if (conference && conferenceJoined)
 * { endConference(); return } }`, and `endSession()` reaches it with none of those options set —
 * so on a PEER call whose conference is joined it would end the conference for everyone instead
 * of just leaving. It has not fired on any measured run (it returns early, before
 * `resetAllStores()`, and the session state was observed clearing every time), and there is no
 * public way to pass `forceLeave`. Worth knowing if a release is ever seen to end a call.
 *
 * Nothing here may throw. The Calls SDK is optional and so is every method read off it, and a
 * release that fails is not a reason to abandon an answered call: the prepare is reaped by the
 * SDK's own `prepareTimeout` eventually, and the worst case is the overlap this prevents, not a
 * worse one. A lever that throws still falls through to the wait, because a half-done teardown
 * is the one state most worth waiting out.
 */
export const releasePreparedSessionForJoin = async (
  calls: CallsSdkLike | null | undefined,
  sessionId: string | undefined,
  options: TeardownWaitOptions = {}
): Promise<PreparedSessionRelease> => {
  const nothingToDo: PreparedSessionRelease = {
    released: false,
    settled: true,
    waitedMs: 0,
    via: "none",
  };

  let session: ActiveSessionLike | null | undefined;
  try {
    session = calls?.getActiveSession?.();
    if (!preparedSessionNeedsRelease(session, sessionId)) return nothingToDo;
  } catch (e) {
    console.log("[CometChatOngoingCall] could not read the active session", e);
    return nothingToDo;
  }

  // No lever: an SDK this Kit cannot drive. Reporting `released: false` keeps the call site from
  // logging a release that never happened, and the mount proceeds exactly as it did before this
  // guard existed.
  if (typeof calls?.endSession !== "function") return nothingToDo;

  // SUBSCRIBE FIRST. The teardown can finish inside the same tick as the lever, and the event
  // bus keeps no backlog — see watchForConnectionClosed.
  const watch = watchForConnectionClosed(calls, options);

  try {
    // ON the handle, never through a saved reference: these are statics that use `this`, and
    // the voip package records a detached one throwing "this.isUserLoggedIn is not a function"
    // on device for `endCall`. A mock is a plain function, so only a device shows it.
    calls.endSession();
  } catch (e) {
    // Not fatal, and deliberately not rethrown: see above. Fall through to the wait.
    console.log("[CometChatOngoingCall] could not release the prepared session", e);
  }

  return { released: true, ...(await watch.closed) };
};

/**
 * Give up this device's prepared pre-join of `sessionId` and WAIT for it, so that the
 * `CometChatCalls.endCall(sessionId, status)` that follows actually reaches the server.
 *
 * AWAIT THIS BEFORE EVERY RING-TIME `endCall`. It is not tidiness and it is not a race that
 * usually goes the right way: without it the cancel is swallowed every single time.
 *
 * ## What it is working around
 *
 * `endCall` in `@cometchat/calls-sdk-react-native@5.1.0` has an announce-only fast path, and
 * the whole of it is these four lines (`dist/index.mjs`, de-minified):
 *
 *     async endCall(sessionId, status = "rejected") {
 *       …
 *       if (this.getActiveSession()?.sessionId === sessionId) {
 *         const announced = announceCallEnded(status);
 *         if ((this.leaveSession(), announced)) return { data: undefined, error: null };
 *       }
 *       return await executeHTTPRequest({ method: "PUT", endpoint: `calls/${sessionId}`, … });
 *     }
 *
 * So when this device still holds the session for the call being ended, `endCall` broadcasts
 * `{ type: "cc-calls-internal-event", event: status }` into the conference, leaves, and
 * RETURNS SUCCESS — `error: null` — without ever making the `PUT`. Nothing server-side is told
 * the call was cancelled, and `cc-calls-internal-event` has exactly one occurrence in the whole
 * shipped bundle: the `sendMessage` that emits it. No handler, on this platform, reads it back.
 *
 * Both halves of the guard are satisfied by a caller that is merely RINGING, which is the trap:
 *  - `getActiveSession()` is `isSessionActive() ? session : null`, and `isSessionActive()` is
 *    `preparing || phase !== "idle" && phase !== "left"` — `"prepared"` passes;
 *  - `connect(sessionId)` records the id on the session, so `?.sessionId === sessionId` holds;
 *  - `announceCallEnded` needs only `conference && conferenceJoined`, and a signalling-only
 *    pre-join has joined the conference room (invisibly, with no tracks) — so it returns true.
 *
 * And the obvious defence does not work. `CometChatOutgoingCall.releasePreparedSession` already
 * ran `CometChatCalls.leaveSession()` a line earlier, but that static returns `void` after
 * queueing its work on the SDK's `sessionMutex`, while `endCall`'s prologue above is
 * SYNCHRONOUS — so the phase is still `"prepared"` and the conference still joined when the
 * guard reads them. The fast path wins deterministically, not occasionally.
 *
 * ## What that cost
 *
 * ENG-41340 / ENG-41343 / ENG-41350. The callee's native ring has three ways to learn that a
 * caller gave up: the Call Flow Revamp's §3.6 `onParticipantLeft` over the calling websocket;
 * the terminal `cancelled` push; and its own 45-second ring window. The first is dead for a
 * Kit-placed call whatever this function does — the Kit's caller leaves as a PREPARED remote,
 * and the SDK publishes nothing for one (`onUserLeft` is
 * `!removePreparedRemote(pid) && (… removeParticipant(pid) …)`, and `removeParticipant` is the
 * only publisher of `onParticipantLeft`). That leaves the push, which is generated from the
 * status change this function exists to let through. Without it the ring survived the cancel by
 * 5s on Android and 10–25s on iOS, still offering Answer for a call that was over.
 *
 * ## Why `leave()` and not `endSession()`
 *
 * `endCall`'s guard reads the SDK's state machine and the conference store, both of which
 * `leave()` resolves on — that is the same 81ms teardown {@link ActiveSessionLike} records as
 * too early for {@link releasePreparedSessionForJoin}, and here it is exactly the signal wanted.
 * EXCEPT for a peer session (every Kit-placed 1:1 caller, since `isPeerCall` moved onto
 * `initiateCall`): there `leave()` takes the `isPeerCall && !forceLeave -> endConference(); return`
 * branch and resolves with the phase still `prepared`, so this function returning is NOT the
 * guard clearing. {@link endRingingCall} waits for that separately; nothing else should call
 * this and then `endCall` directly.
 * `endSession()` is the wrong verb besides: it reaches the core teardown with `shouldEndSession`
 * set, which on a peer call whose conference is joined ends the conference for everyone.
 *
 * {@link preparedSessionNeedsRelease} makes the decision, so the safety rule is the one already
 * asserted elsewhere and not a second copy of it: NEVER a session that is joined with media, and
 * never another call's prepare. A caller whose call has connected is not cancelling it.
 *
 * Nothing here may throw, and a failure is not a reason to skip the `endCall` that follows: an
 * `endCall` that takes the fast path is exactly what happens today, so the worst case is the
 * behaviour being replaced. An SDK with no `leave()` degrades to precisely that.
 *
 * @returns whether a prepared session was released and awaited.
 */
export const releaseSessionBeforeEndCall = async (
  calls: CallsSdkLike | null | undefined,
  sessionId: string | undefined
): Promise<boolean> => {
  let session: ActiveSessionLike | null | undefined;
  try {
    session = calls?.getActiveSession?.();
    if (!preparedSessionNeedsRelease(session, sessionId)) return false;
  } catch (e) {
    console.log("[CometChatCalls] could not read the active session before endCall", e);
    return false;
  }

  // ON the session object, never through a detached reference: these methods use `this`, and the
  // voip package records a detached `endCall` throwing "this.isUserLoggedIn is not a function"
  // on device. A mock is a plain function, so only a device shows it.
  if (typeof session?.leave !== "function") return false;

  try {
    await session.leave();
    return true;
  } catch (e) {
    // Half-released is still better than not released, and the endCall goes out either way.
    console.log("[CometChatCalls] could not release the prepared session before endCall", e);
    return false;
  }
};

/**
 * How long {@link endRingingCall} waits for `endCall`'s guard to clear after the release.
 *
 * A PEER (1:1) session's release does not change its phase: the core teardown fires
 * `endConference()` and returns, and the phase only leaves `prepared` when the server's
 * `CONFERENCE_DESTROYED` echo runs `leaveSession({ forceLeave: true })` — about 1100ms on device.
 * Three times that, matching the voip package's `DECLINE_RELEASE_SETTLE_MS`. Nothing on screen
 * waits for it: every call site has already dismissed its UI.
 */
export const END_CALL_RELEASE_SETTLE_MS = 3000;
/** How often {@link endRingingCall} re-reads the guard while it waits. */
export const END_CALL_RELEASE_POLL_MS = 50;

/** What {@link endRingingCall} resolves with: `endCall`'s own `{ data, error }`, plus what it did. */
export interface EndRingingCallResult {
  data?: any;
  error?: any;
  /**
   * Whether `endCall` took its REQUEST path (`PUT /calls/{sessionId}`) rather than its no-PUT fast
   * path. Not an inference from timing: it is `endCall`'s own guard,
   * `getActiveSession()?.sessionId === sessionId`, read in the same synchronous tick in which
   * `endCall` reads it (its prologue has no `await` before the guard). The SDK's return value
   * cannot tell the two apart — both answer `{ data: undefined, error: null }`.
   */
  requestSent: boolean;
  /** How long the wait for the guard to clear took, in ms (0 when nothing was held). */
  waitedMs: number;
}

const END_LOG = "[CometChatCalls-kit] endRingingCall";

/**
 * End a call that is still RINGING — cancelled by its caller, declined, or rung out — in the one
 * order that actually reaches the server: release the prepared session, WAIT UNTIL `endCall`'s
 * OWN GUARD NO LONGER MATCHES, then call `endCall`.
 *
 * `EndCallStatus` is `'rejected' | 'cancelled' | 'busy' | 'unanswered'`, and every one of those
 * four describes a call that never connected. A call the user is ON is ended by LEAVING it
 * (`endSession()`), never through here.
 *
 * ## Why it waits on the guard, not on `leave()`
 *
 * `endCall` in `@cometchat/calls-sdk-react-native@5.1.0` (dist `static async endCall`) opens with
 * `if (this.getActiveSession()?.sessionId === e) { let e = announceCallEnded(S);
 * if (this.leaveSession(), e) return { data: void 0, error: null } }` — announce into the room,
 * leave, and return success WITHOUT the `PUT calls/{id}`. Releasing first
 * ({@link releaseSessionBeforeEndCall}) used to be enough, because a NON-peer `leave()` resolves
 * with the phase already moved on. It is not enough for a 1:1 caller since that session is
 * prepared with `isPeerCall: true` (`CallInitiationUtils.sessionSettingsFor`): core
 * `leaveSession()` then takes `if (e.shouldEndSession || C && !e.forceLeave) { … if (e && S)
 * { useConferenceStore.getState().endConference(); return } }`, i.e. fires the conference end
 * (an un-awaited `async`) and returns with `sessionPhase` untouched. `session.leave()` resolves at
 * once, `getActiveSession()` (`session.isSessionActive() ? session : null`, true while
 * `prepared`) still returns the session, and the guard still matches. The phase moves to `left`
 * only when `onConferenceFailed(CONFERENCE_DESTROYED)` runs `leaveSession({ forceLeave: !0 })`.
 * So this polls the exact condition `endCall` reads. The voip package does the same
 * (`releaseBeforeEndCall`).
 *
 * ## When the guard never clears
 *
 * After {@link END_CALL_RELEASE_SETTLE_MS} the `endCall` is sent anyway, and logged as NOT
 * reaching the server. Still sending is deliberate: there is no public lever that passes
 * `forceLeave`, so nothing this function can do makes the `PUT` go out while the session is held,
 * and the fast path still does the two useful things left — it announces the status in the room
 * and runs `leaveSession()` again, which re-issues the conference end in case the first was lost.
 * Not sending would do neither. The usual cause is a server echo that is not coming (offline, or
 * `end()` refused), in which case a `PUT` would not have got through either.
 *
 * It is one function rather than lines at each call site because the sites must not drift: the
 * caller's cancel (`CometChatCallButtons`, `CometChatCallLogs`, an app's own screen — all through
 * `CallInitiationUtils.endCall`) and the ring timing out (`CometChatOutgoingCall`).
 *
 * Logs unconditionally, release builds included — `console.log` reaches logcat as
 * `ReactNativeJS`, and which branch ran is the one fact that explains a missing call status:
 *   `[CometChatCalls-kit] endRingingCall <id> not held — sending endCall(<status>)`
 *   `[CometChatCalls-kit] endRingingCall <id> cleared after <n>ms — sending endCall(<status>)`
 *   `[CometChatCalls-kit] endRingingCall <id> still held after <n>ms — sending endCall(<status>) anyway; …`
 * then one of
 *   `… <id> endCall(<status>): PUT sent, server accepted it`
 *   `… <id> endCall(<status>): PUT sent, failed: <error>`
 *   `… <id> endCall(<status>): fast path, NO PUT — the server will not record "<status>"`
 *
 * Never rejects, and never throws. `endCall` reports failure as `error` ON its result rather than
 * by rejecting, so the result is handed back whole for the call site to report.
 */
export const endRingingCall = async (
  calls: (CallsSdkLike & { endCall?: (s: string, status: string) => Promise<any> }) | null | undefined,
  sessionId: string | undefined,
  status: "rejected" | "cancelled" | "busy" | "unanswered",
  timing?: { settleMs?: number; pollMs?: number }
): Promise<EndRingingCallResult | undefined> => {
  if (!sessionId) return undefined;
  if (typeof calls?.endCall !== "function") return undefined;

  /** `endCall`'s own guard, read the way it reads it. */
  const held = (): boolean => {
    try {
      return calls.getActiveSession?.()?.sessionId === sessionId;
    } catch {
      return false;
    }
  };
  /** Worth waiting on: still merely preparing/prepared. A joined call will not clear by itself. */
  const heldAsPrepare = (): boolean => {
    try {
      const session = calls.getActiveSession?.();
      if (session?.sessionId !== sessionId) return false;
      if (session.isSessionJoined?.() === true) return false;
      const state = session.getSessionState?.();
      return state === undefined || state === "preparing" || state === "prepared";
    } catch {
      return false;
    }
  };

  const heldAtStart = held();
  await releaseSessionBeforeEndCall(calls, sessionId);

  const settleMs = timing?.settleMs ?? END_CALL_RELEASE_SETTLE_MS;
  const pollMs = timing?.pollMs ?? END_CALL_RELEASE_POLL_MS;
  const startedAt = Date.now();
  while (heldAsPrepare() && Date.now() - startedAt < settleMs) {
    await new Promise<void>((resolve) => setTimeout(resolve, pollMs));
  }
  const waitedMs = Date.now() - startedAt;

  if (!heldAtStart && !held()) {
    console.log(`${END_LOG} ${sessionId} not held — sending endCall(${status})`);
  } else if (!held()) {
    console.log(`${END_LOG} ${sessionId} cleared after ${waitedMs}ms — sending endCall(${status})`);
  } else {
    console.log(
      `${END_LOG} ${sessionId} still held after ${waitedMs}ms — sending endCall(${status}) anyway; ` +
        `it can only announce in the room and re-issue the conference end`
    );
  }

  // Read in the SAME synchronous tick as `endCall`'s own guard: nothing is awaited between this
  // line and the call below, and `endCall`'s prologue awaits nothing before its guard.
  let requestSent = !held();
  let result: any;
  try {
    // ON the handle, never through a saved reference: `endCall` is a static that uses `this`,
    // and the voip package records a detached one throwing "this.isUserLoggedIn is not a
    // function" on device. A mock is a plain function, so only a device shows it.
    result = await calls.endCall(sessionId, status);
  } catch (e) {
    // Documented as never rejecting; a build where it does must not take the call site with it.
    result = { error: e };
  }

  // `endCall`'s two checks that come BEFORE the guard return without any request either.
  const refusedEarly =
    result?.error?.name === "USER_NOT_LOGGED_IN" || result?.error?.name === "VALIDATION_ERROR";
  if (refusedEarly) {
    requestSent = false;
    console.log(`${END_LOG} ${sessionId} endCall(${status}): refused before any request:`, result.error);
  } else if (!requestSent) {
    console.log(
      `${END_LOG} ${sessionId} endCall(${status}): fast path, NO PUT — the server will not record "${status}"`
    );
  } else if (result?.error) {
    console.log(`${END_LOG} ${sessionId} endCall(${status}): PUT sent, failed:`, result.error);
  } else {
    console.log(`${END_LOG} ${sessionId} endCall(${status}): PUT sent, server accepted it`);
  }

  return { ...(result ?? {}), requestSent, waitedMs };
};
