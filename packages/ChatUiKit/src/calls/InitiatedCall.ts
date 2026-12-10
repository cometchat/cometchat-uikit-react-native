import { CometChat } from "@cometchat/chat-sdk-react-native";
import { buildCallMessage } from "./CallMessage";

/**
 * A `CometChat.Call` built from what `CometChatCalls.initiateCall` hands back.
 *
 * `initiateCall` resolves with a flat `InitiatedCall` POJO, not a Chat SDK model, but
 * everything downstream speaks `CometChat.Call`: `CometChatOutgoingCall` calls `getCategory()`,
 * `getType()`, `getSessionId()`, `getReceiver()` and `setStatus()` on it, the `ccOutgoingCall`
 * event is documented as carrying a Call, and the sample apps read it as one. Handing the POJO
 * straight through would break all three, so the POJO is poured into a real Call here and that
 * is the only object that leaves this function.
 *
 * Shared by `CometChatCallButtons` (placing a call) and `CometChatCallLogs` (redialling one),
 * which both place calls through `initiateCall` and both need the same object out of it. It
 * lives here rather than in either of them because there is one correct way to do this and two
 * copies of it would drift — the session id in particular is load-bearing in a way that is not
 * obvious from a call site.
 *
 * The POJO is typed `any` on purpose: the Calls SDK is an optional peer and its types are not
 * resolvable from this package (see PushPackage / CallingPackage for the same reason), so the
 * fields are read defensively rather than against an interface that may not be there.
 */
export const buildCallFromInitiated = (
  initiated: any,
  type: any,
  receiverID: string,
  receiverType: string,
  /** The callee, for the name and avatar the outgoing screen renders. */
  receiver?: CometChat.User | CometChat.Group,
  /** This device's user, so the call reads as outgoing wherever a sender is compared. */
  sender?: CometChat.User
): CometChat.Call => {
  // The outgoing screen renders the callee's name and avatar straight off the receiver, so
  // this is what the user actually sees while it rings. Without one, the id is all there is
  // (and a name is mandatory: `User.getName()` throws without one).
  let callee = receiver;
  if (!callee) {
    if (receiverType === CometChat.RECEIVER_TYPE.GROUP) {
      callee = new CometChat.Group(receiverID, receiverID);
    } else {
      callee = new CometChat.User(receiverID);
      callee.setName(receiverID);
    }
  }

  // The session ID is the load-bearing field: the outgoing screen's signalling join, the
  // ring deadline and the cancel all address the call by it. `initiatedAt` doubles as
  // `sentAt`, which the list reads for the receipt (none on an outgoing message reads as a
  // pending clock), the day separator and ordering; seconds, or now when the POJO has none.
  const call = buildCallMessage({
    sessionId: initiated?.sessionId,
    callType: type,
    receiverType,
    receiver: callee,
    initiator: sender,
    status: initiated?.status ?? CometChat.CALL_STATUS.INITIATED,
    initiatedAt:
      typeof initiated?.initiatedAt === "number"
        ? initiated.initiatedAt
        : Math.round(Date.now() / 1000),
  });

  if (initiated?.conversationId) {
    call.setConversationId(initiated.conversationId);
  }
  // `messageId` is a string on the wire; setId takes a number and a NaN id would poison any
  // consumer that keys on it.
  const messageId = Number(initiated?.messageId);
  if (Number.isFinite(messageId)) {
    call.setId(messageId);
  }
  // The de-duplication key. `CometChatMessageList.addToMessageList` matches an incoming message
  // against the list by `id` OR `muid` and UPDATES the match instead of inserting; with neither,
  // every re-emit of this call (`ccOutgoingCall`, then `ccCallRejected` / `ccCallEnded` carrying
  // the same call with a new status) appends a SECOND bubble, and `keyExtractor` falls back to
  // the list index for its React key. The `setId` above is conditional precisely because a
  // messageId is not guaranteed on the POJO, so the session id is the only identity this call
  // always has — and it is unique per call.
  if (initiated?.sessionId) {
    call.setMuid(String(initiated.sessionId));
  }
  return call;
};
