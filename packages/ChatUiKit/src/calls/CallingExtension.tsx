import { CometChat } from "@cometchat/chat-sdk-react-native";
import { CometChatUIKit } from "../shared/CometChatUiKit/CometChatUIKit";
import { ChatConfigurator, ExtensionsDataSource } from "../shared/framework";
import { CallingConfiguration } from "./CallingConfiguration";
import { CallingExtensionDecorator } from "./CallingExtensionDecorator";
import { CallingPackage } from "./CallingPackage";
import { getRingingOutgoingCall } from "./RingingCall";

const CometChatCalls = CallingPackage.CometChatCalls;

/**
 * The listener that keeps the Calls SDK's session in step with the Chat SDK's.
 *
 * A fixed id on purpose: `addLoginListener` replaces a listener registered under the same id,
 * so the extension being enabled again (which happens on every
 * `CometChatUIKit.enableExtensions()` — see addExtension) re-registers rather than stacking.
 */
const CALLS_LOGIN_LISTENER_ID = "__CometChatCallingExtension_CallsLogin__";

/**
 * The sync in flight, so the Calls SDK never sees two logins, or a login and a logout, at once.
 *
 * Module scope rather than instance scope because the SDK session is process-wide: two
 * `CallingExtension` instances (an app that passes its own `callingExtension` AND has the Kit
 * fall back to a default one) must share it.
 */
let callsSyncInFlight: Promise<void> | undefined;

/**
 * A sync was asked for while one was in flight, so another run is owed when it settles.
 *
 * The in-flight run read `CometChat.getLoggedinUser()` when it STARTED. After a fast user
 * switch or a logout that is no longer the Chat SDK's user, so dropping the later request would
 * leave the Calls SDK on the previous user.
 */
let callsSyncRerunRequested = false;

/**
 * A logout signal arrived (`logoutSuccess`, or `CometChatUIKit.logout()`) and the Calls SDK has
 * not been logged out for it yet.
 *
 * The ONLY thing that may log the Calls SDK out. A Chat SDK that reads no user is not proof of a
 * logout: see the `!me` branch of {@link syncCallsSdk}.
 */
let callsLogoutOwed = false;

/** The Calls SDK init in flight, so the login can wait for it rather than fail ahead of it. */
let callsInitInFlight: Promise<void> | undefined;

/**
 * Make the Calls SDK's session match the Chat SDK's current user: log it in, move it to a new
 * user or token, or log it out.
 *
 * THE KIT USED TO NEVER LOG THE CALLS SDK IN, and that single omission is what made every
 * `CometChatCalls` request unusable from inside the Kit. `init()` only identifies the APP;
 * every authenticated Calls SDK request — `initiateCall`, `endCall`, `connect`,
 * `generateToken` — is authenticated with a USER's auth token and answers `USER_NOT_LOGGED_IN`
 * without one. The Chat SDK's login does NOT log the Calls SDK in; they hold separate sessions.
 *
 * `loginWithAuthToken` is preferred over `login(uid, authKey)` because the Kit already HOLDS a
 * token: `CometChat.getLoggedinUser()` hands back the logged-in `User` with its auth token on
 * it, so the token route needs no auth key and works for an app that logs in with an auth token
 * and never ships an auth key at all (the production shape — an auth key in a mobile binary is
 * a credential leak). `login(uid, authKey)` is the fallback for a restored user with no token.
 *
 * Compares TOKENS, not uids: a same-user re-login on a new token still needs the new token. A
 * different token needs no logout first: `loginWithAuthToken` drops the held session itself,
 * and `login(uid, authKey)` does the same for a different uid.
 *
 * Best effort by design. A failure here costs the Calls SDK paths, and every one of them
 * already degrades on its own (no ringing, no pre-join); it must never fail a Chat SDK login or
 * logout, or throw into `ChatConfigurator.enable`.
 */
const syncCallsSdk = async (): Promise<void> => {
  const calls = CometChatCalls as any;
  if (!CallingPackage.isCallingPackageInstalled || typeof calls?.loginWithAuthToken !== "function") {
    return;
  }

  // The login is authenticated against the app the init configured, so it has to wait for it.
  // A login issued before init resolves fails with the SDK not initialised.
  try {
    await callsInitInFlight;
  } catch {
    // init reported its own failure through onError; nothing to log twice.
  }

  const me = await CometChat.getLoggedinUser().catch(() => null);

  if (!me) {
    // A null read alone is NOT a logout. The Chat SDK empties its saved user while it is still
    // logged in on the same token: its internal restart (stored app settings outdated at init,
    // e.g. after an SDK upgrade, or ERR_SETTINGS_HASH_OUTDATED mid-session) clears the cache and
    // logs straight back in with no listener event, and a uid login over a different user
    // clears the store before saving the new one. `CometChatCalls.logout()` calls the same
    // DELETE /me, so running it in such a window would sign the Chat SDK out on the server.
    // So it runs only for a logout signal, and only when the Calls SDK holds somebody, which
    // also makes the second signal for the same logout a no-op.
    if (!callsLogoutOwed) return;
    callsLogoutOwed = false;
    if (!calls.getLoggedInUser?.()) return;
    try {
      await calls.logout();
      console.log("[CallingExtension] Calls SDK logged out");
    } catch (e) {
      console.log("[CallingExtension] could not log the Calls SDK out after Chat SDK logout", e);
    }
    return;
  }

  // A user is logged in again (a logout followed by a fast login): any owed logout is
  // superseded, because the login below replaces the Calls session itself.
  callsLogoutOwed = false;

  const authToken = me.getAuthToken?.();
  // Already this token's session. The common case: enableExtensions() runs on every
  // getLoggedInUser() call, so this is reached far more often than a login happens.
  if (authToken && calls.getUserAuthToken?.() === authToken) return;

  try {
    if (authToken) {
      await calls.loginWithAuthToken(authToken);
    } else if (typeof calls.login === "function" && CometChatUIKit.uiKitSettings?.authKey) {
      await calls.login(me.getUid(), CometChatUIKit.uiKitSettings.authKey);
    } else {
      console.log(
        "[CallingExtension] no auth token and no auth key; the Calls SDK stays logged out"
      );
      return;
    }
    console.log("[CallingExtension] Calls SDK logged in");
  } catch (e) {
    // Expected in the field: offline at login, a revoked token, a dedicated deployment the
    // Calls SDK cannot reach. The Kit's Calls SDK paths each degrade on their own.
    console.log("[CallingExtension] Calls SDK login failed; calling features are degraded", e);
  }
};

/**
 * Run {@link syncCallsSdk} one at a time, ending on the CURRENT Chat SDK user, and never let it
 * reject into the caller.
 *
 * Every entry point goes through here: `enable()`, the login listener's `loginSuccess` and
 * `logoutSuccess`, and `CometChatUIKit.logout()`. The last two pass `{ logout: true }`: the
 * Calls SDK is logged out only on that signal, never on a Chat SDK that merely reads no user. One serial queue is what keeps a login from
 * overlapping a logout, and what makes the listener and `CometChatUIKit.logout()` share one
 * Calls SDK logout: whichever asks second gets a run that finds nobody left to log out.
 *
 * A request that arrives mid-run earns exactly one more run after the current one settles,
 * however many requests arrived. That run re-reads the Chat SDK user and is a no-op when the
 * Calls SDK already matches it, so the common repeat `enableExtensions()` costs one lookup.
 *
 * @internal Not part of the Kit's public API; the calls barrel does not re-export it.
 */
export const requestCallsSdkSync = (options?: { logout?: boolean }): void => {
  if (options?.logout) callsLogoutOwed = true;
  if (callsSyncInFlight) {
    callsSyncRerunRequested = true;
    return;
  }
  callsSyncInFlight = syncCallsSdk()
    .catch((e) => {
      console.log("[CallingExtension] Calls SDK sync threw", e);
    })
    .finally(() => {
      callsSyncInFlight = undefined;
      if (callsSyncRerunRequested) {
        callsSyncRerunRequested = false;
        requestCallsSdkSync();
      }
    });
};

/**
 * How long `CometChatUIKit.logout()` waits for this device's call to end before it logs out
 * anyway. A cancel through `CallInitiationUtils.endCall` can take up to
 * `END_CALL_RELEASE_SETTLE_MS` (3 s) to give the prepared session up before its PUT goes out, so
 * the bound leaves room for that plus the request.
 */
const LOGOUT_CALL_END_BOUND_MS = 5_000;

/**
 * End this device's call before a logout: cancel the outgoing call it is ringing, or leave the call
 * it is in. What `CometChatUIKit.logout()` awaits BEFORE `CometChat.logout()`.
 *
 * It has to come first. The Chat SDK's logout sends `DELETE /me` on the same auth token the Calls
 * SDK is logged in with (see `syncCallsSdk`), so after it no Calls SDK request is authenticated —
 * and neither SDK's logout ends a call by itself: measured, a logout mid-ring left the callee
 * ringing to its own timeout and the caller holding its prepared session.
 *
 *  • A ringing OUTGOING call is cancelled through the outgoing screen's own registration
 *    (`RingingCall.ts`), which closes the screen and sends `cancelled` so the PUT really reaches
 *    the server.
 *  • A JOINED call (either direction) is left.
 *  • An INCOMING call that is only ringing — a prepared session nobody registered — is left alone:
 *    a logout is not a decline, and the user's other devices may still answer it.
 *
 * Bounded by {@link LOGOUT_CALL_END_BOUND_MS} and never rejects, so it can neither block nor fail
 * the logout. A no-op without the calls package.
 *
 * An app that calls `CometChat.logout()` directly never reaches this; only
 * `CometChatUIKit.logout()` does. Its `logoutSuccess` listener is too late to help: the token is
 * already revoked by then.
 *
 * @internal Not part of the Kit's public API; the calls barrel does not re-export it.
 */
export const endCallsBeforeLogout = async (): Promise<void> => {
  if (!CallingPackage.isCallingPackageInstalled) return;
  const endCalls = async () => {
    const calls = CometChatCalls as any;
    const state = calls?.getActiveSession?.()?.getSessionState?.();
    if (state === "joining" || state === "joined") {
      if (typeof calls.leaveSession === "function") await calls.leaveSession();
      else if (typeof calls.endSession === "function") await calls.endSession();
      return;
    }
    const ringing = getRingingOutgoingCall();
    if (ringing) await ringing.endForLogout();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      endCalls().catch((e) => {
        console.log("[CallingExtension] could not end the call before logout", e);
      }),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, LOGOUT_CALL_END_BOUND_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

export class CallingExtension extends ExtensionsDataSource {
  configuration?: CallingConfiguration;

  CallingExtension({ configuration }: { configuration?: CallingConfiguration }) {
    if (configuration) this.configuration = configuration;
  }

  constructor(configuration?: CallingConfiguration ) {
    super();
    if (configuration) this.configuration = configuration;
  }

  enable() {
    this.addExtension();
  }

  override addExtension(): void {
    ChatConfigurator.enable((dataSource) => {
      const onInit = () =>
        console.log("CometChatCalls initialization completed successfully");
      const onError = (error: CometChat.CometChatException) =>
        console.log("CometChatCalls initialization failed with error:", error);

      const callsInitSettings = CometChatUIKit.callsInitSettings;
      if (callsInitSettings && typeof CometChatCalls.initFromSettings === "function") {
        // ai-agent path: initFromSettings writes integrationSource = "ai-agent".
        // typeof guard degrades to plain init() for Calls SDKs without it (RN calls SDK < the release that adds initFromSettings).
        callsInitInFlight = CometChatCalls.initFromSettings(callsInitSettings).then(onInit, onError);
      } else {
        // Plain init() path — unchanged for developers.
        const callAppSettings = new CometChatCalls.CallAppSettingsBuilder()
          .setAppId(CometChatUIKit.uiKitSettings.appId)
          .setRegion(CometChatUIKit.uiKitSettings.region)
          .build();
        callsInitInFlight = CometChatCalls.init(callAppSettings).then(onInit, onError);
      }

      // AFTER init, and only ever reached with a logged-in Chat SDK user: the Kit enables its
      // extensions from CometChatUIKit.enableExtensions(), which runs on the restored-session
      // path of init(), on login() and on getLoggedInUser() — and never without a user. That
      // makes this the Kit's own "after Chat SDK login" hook, and the repeat calls are what
      // make it survive a re-login (the sync is a no-op when the Calls SDK already matches).
      requestCallsSdkSync();

      // An app that logs in or out with `CometChat.login()` / `CometChat.logout()` directly
      // never reaches enableExtensions() again, so the line above would only ever see the user
      // who was already logged in when the Kit started.
      this.attachCallsLoginListener();

      return new CallingExtensionDecorator({
        dataSource,
        configuration: this.configuration,
      });
    });
  }

  /**
   * Keep the Calls SDK's session following the Chat SDK's for the whole process lifetime.
   *
   * The keys are the Chat SDK's own: its `LoginListener` copies `loginSuccess`, `loginFailure`,
   * `logoutSuccess` and `logoutFailure` and silently drops anything else. A direct
   * `CometChat.login()` over a different stored user switches SILENTLY — `loginSuccess` for the
   * new user with no `logoutSuccess` first — which the token compare in the sync covers. The
   * Chat SDK calls these inside its own login and logout, so neither may throw;
   * `requestCallsSdkSync` never does.
   *
   * Attached from `enable()`, so a direct `CometChat.login()` / `CometChat.logout()` is followed
   * only once the Kit has enabled its extensions with a user in this process.
   */
  private attachCallsLoginListener(): void {
    if (!CallingPackage.isCallingPackageInstalled) return;
    CometChat.addLoginListener(
      CALLS_LOGIN_LISTENER_ID,
      new CometChat.LoginListener({
        loginSuccess: () => {
          requestCallsSdkSync();
        },
        logoutSuccess: () => {
          requestCallsSdkSync({ logout: true });
        },
      })
    );
  }

  override getExtensionId(): string {
    return "calling";
  }
}
