import { CallingPackage } from "./CallingPackage";

/**
 * The caller's side of a RINGING call that no Calls SDK event reports.
 *
 * Internal: not re-exported from the calls barrel.
 *
 * Two pieces live here, beside `CallInitiation.ts`, because both are about a call that has been
 * placed and not yet answered:
 *
 *  • {@link readCallStatus}. A callee that declines before its pre-join finishes reaches the caller
 *    on NO channel: a prepared remote's leave is swallowed by the SDK, there is no Chat SDK call
 *    message any more, and the room close (when there is one) has no payload. The call's own record
 *    on the server does know (`initiated` → `rejected`), so the outgoing screen reads it while it
 *    rings. Same read as the React web kit's `readCallStatus` (`src/context/calls/ringingCall.ts`).
 *  • The ringing-call slot ({@link setRingingOutgoingCall}), so `CometChatUIKit.logout()` can
 *    cancel the call this device is placing before the Chat SDK's logout revokes the token
 *    (see `endCallsBeforeLogout` in `CallingExtension.tsx`).
 */

/** How often the outgoing screen reads the call's status while it rings. */
export const CALL_STATUS_POLL_MS = 3_000;

/** How long one status read may take before it counts as unread, so a stuck request can't stop the reads. */
export const CALL_STATUS_READ_TIMEOUT_MS = 10_000;

/**
 * How long the read on a room close may take. Short on purpose: the screen waits for it before it
 * ends, and a closed room must never leave the user on a hanging screen.
 */
export const ROOM_CLOSE_STATUS_READ_TIMEOUT_MS = 2_000;

/** Statuses after which nobody will answer. */
export const RING_OVER_STATUSES: ReadonlySet<string> = new Set([
  "rejected",
  "busy",
  "cancelled",
  "unanswered",
  "ended",
]);

/**
 * The base URL of the Calls SDK's `call` API, exactly as the SDK itself builds it.
 *
 * `getBaseURL('call')` is the SDK's own (calls-sdk-react-native 5.1.0 / 5.1.1): it returns the
 * app's configured `host` when there is one — a full URL including `/v3.0`, which is how a staging
 * or dedicated deployment is configured through `initFromSettings({ callsSDK: { host } })` — and
 * otherwise the SDK's default. Reading it rather than rebuilding it is what keeps this read on the
 * same backend as `initiateCall` (which posts to the same base). It is declared `private` in the
 * SDK's typings but is a plain static method at runtime; an SDK without it leaves the status
 * unread, never guessed.
 */
const callsBaseUrl = (calls: any): string | undefined => {
  try {
    const base = typeof calls?.getBaseURL === "function" ? calls.getBaseURL("call") : undefined;
    // The SDK joins `${base}/${endpoint}`; a host configured with a trailing slash would double it.
    return typeof base === "string" && base ? base.replace(/\/+$/, "") : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The call's status on the server (`initiated`, `ongoing`, `rejected`, ...), or `null` when it can't
 * be read this time.
 *
 * Returns `null` SYNCHRONOUSLY, without a request, when it cannot read at all — no Calls SDK, no
 * logged-in Calls user, no `fetch`, no base URL — so a caller can keep its existing synchronous path
 * in that case. Otherwise the promise never rejects: a failed, non-OK or late read resolves `null`.
 *
 * Never logs: the request carries the user's auth token.
 */
export const readCallStatus = (
  sessionId: string | undefined,
  timeoutMs: number = CALL_STATUS_READ_TIMEOUT_MS
): Promise<string | null> | null => {
  if (!sessionId || !CallingPackage.isCallingPackageInstalled) return null;
  const calls = CallingPackage.CometChatCalls as any;
  let authToken: string | null | undefined;
  try {
    authToken = calls?.getUserAuthToken?.();
  } catch {
    authToken = undefined;
  }
  const base = callsBaseUrl(calls);
  const appId: string | undefined = calls?.appSettings?.appId;
  if (!authToken || !base || !appId || typeof fetch !== "function") return null;

  const abort = typeof AbortController === "function" ? new AbortController() : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Resolves null at the deadline even where AbortController is missing or the request ignores it.
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      abort?.abort();
      resolve(null);
    }, timeoutMs);
  });
  const read = (async (): Promise<string | null> => {
    const response = await fetch(`${base}/calls/${encodeURIComponent(sessionId)}`, {
      method: "GET",
      headers: { accept: "application/json", appid: appId, authtoken: authToken },
      signal: abort?.signal,
    });
    if (!response?.ok) return null;
    const body: any = await response.json();
    const record = Array.isArray(body?.data) ? body.data[0] : body?.data;
    return typeof record?.status === "string" ? record.status : null;
  })().catch(() => null);
  return Promise.race([read, late]).finally(() => clearTimeout(timer));
};

/** The outgoing call this device is ringing, as `CometChatOutgoingCall` registers it. */
export interface RingingOutgoingCall {
  sessionId: string;
  /**
   * End the ring as `cancelled` for a logout: close the outgoing screen and send the cancel so it
   * really reaches the server. Resolves once the request has settled; never rejects.
   */
  endForLogout: () => Promise<unknown>;
}

/**
 * The one outgoing call ringing on this device, if any. Module scope because the Calls SDK holds one
 * session per process, so there is at most one ringing caller at a time.
 */
let ringingOutgoingCall: RingingOutgoingCall | undefined;

/**
 * Register the call the outgoing screen is ringing. Returns the unregister, which clears the slot
 * only if it still holds THIS call, so a screen that unmounts late cannot clear a newer one's.
 */
export const setRingingOutgoingCall = (ring: RingingOutgoingCall): (() => void) => {
  ringingOutgoingCall = ring;
  return () => {
    if (ringingOutgoingCall === ring) ringingOutgoingCall = undefined;
  };
};

/** The outgoing call this device is ringing, or `undefined`. */
export const getRingingOutgoingCall = (): RingingOutgoingCall | undefined => ringingOutgoingCall;
