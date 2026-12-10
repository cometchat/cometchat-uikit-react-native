import { CometChat } from "@cometchat/chat-sdk-react-native";

/**
 * A `CometChat.Call` for a call the Chat SDK never handed us: one placed through
 * `CometChatCalls.initiateCall`, or one named only by a VoIP push.
 *
 * Built by parsing a server-shaped call message through `CometChatHelper.processMessage`, NOT
 * with `new CometChat.Call()` and its setters: the Chat SDK deprecates both (call messages are
 * created by the backend). Same route as native — Android's `CallMessageJson` + `Call.fromJson`,
 * iOS's `CallMessageFactory` + `CometChat.processMessage`.
 *
 * The JSON mirrors what the server sends, because that is what `Call`'s getters read:
 *   data.entities.by.entity                          → getSender()
 *   data.entities.for.entity                         → getCallReceiver()
 *   data.entities.on.entity.{sessionid,status,initiatedAt} → getSessionId() / getStatus() / getInitiatedAt()
 *   data.entities.on.entity.data.entities.{sender,receiver} → getCallInitiator(), and
 *                                                     getCallReceiver() for an ended/ongoing 1:1
 * `data.metadata` must exist: `Call.getMetadata()` reads it unguarded and the message list calls
 * it during render.
 */
export const buildCallMessage = (f: {
  sessionId: string;
  callType: string;
  receiverType: string;
  receiver: CometChat.User | CometChat.Group;
  /** The caller. Omitted only when nobody can be named. */
  initiator?: CometChat.User;
  status: string;
  /** Seconds. */
  initiatedAt: number;
}): CometChat.Call => {
  const isGroup = f.receiverType === CometChat.RECEIVER_TYPE.GROUP;
  const receiverId = isGroup
    ? (f.receiver as CometChat.Group).getGuid()
    : (f.receiver as CometChat.User).getUid();
  const receiverEntity = {
    entity: f.receiver,
    entityType: isGroup ? CometChat.RECEIVER_TYPE.GROUP : CometChat.RECEIVER_TYPE.USER,
  };
  const initiatorEntity = f.initiator ? { entity: f.initiator, entityType: "user" } : undefined;

  const json = {
    category: CometChat.CATEGORY_CALL,
    type: f.callType,
    receiverType: f.receiverType,
    receiver: receiverId,
    sender: f.initiator?.getUid(),
    data: {
      action: f.status,
      metadata: {},
      entities: {
        ...(initiatorEntity && { by: initiatorEntity }),
        for: receiverEntity,
        on: {
          entityType: "call",
          entity: {
            sessionid: f.sessionId,
            status: f.status,
            initiatedAt: f.initiatedAt,
            data: {
              entities: {
                ...(initiatorEntity && { sender: initiatorEntity }),
                receiver: receiverEntity,
              },
            },
          },
        },
      },
    },
  };

  // ponytail: typed as a Promise, but it returns the parsed message synchronously
  // (`MessageController.trasformJSONMessge`); callHydrators.test.ts fails if that ever changes.
  const call = CometChat.CometChatHelper.processMessage(json) as unknown as CometChat.Call;

  // The parser leaves `receiver` as the raw uid for an ended/ongoing 1:1 call and `sender` as
  // the raw uid when nobody is named; both lists read them as entities. BaseMessage setters, not
  // deprecated.
  call.setReceiver(f.receiver);
  if (f.initiator) call.setSender(f.initiator);
  call.setSentAt(f.initiatedAt);
  return call;
};
