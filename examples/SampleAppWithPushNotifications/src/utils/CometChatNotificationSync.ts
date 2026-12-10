import { CometChat } from '@cometchat/chat-sdk-react-native';
import { CometChatPushNotifications } from '@cometchat/push-notifications-react-native';

/**
 * Keep posted notifications honest when a message is edited or deleted.
 *
 * WHY THE APP HAS TO DO THIS. No push is sent for an edit or a delete — the change arrives
 * over the Chat SDK's websocket only. The push SDK therefore cannot see it, and the
 * notification already on screen keeps the original text. Two failures follow: an edited
 * message shows the stale wording, and a message deleted
 * FOR EVERYONE stays readable in the recipient's shade until they clear it by hand. In-app
 * the delete is already correct — it is only the posted notification that is never
 * reconciled, and this listener is the one place that can do it.
 *
 * Silent on purpose: `reviseNotification` re-posts without alerting, so fixing a typo does
 * not buzz the recipient a second time.
 *
 * Android only today; on iOS the call resolves false and nothing happens, which is why
 * there is no platform check here.
 */
const LISTENER_ID = 'CometChatPN_NotificationSync';

export function setupNotificationSyncOnLogin(): () => void {
  CometChat.addMessageListener(
    LISTENER_ID,
    new CometChat.MessageListener({
      onMessageDeleted: (message: CometChat.BaseMessage) => {
        // No text: this removes the line, and the notification with it if it was the last.
        void CometChatPushNotifications.reviseNotification(
          message.getConversationId(),
          message.getSentAt(),
        );
      },
      onMessageEdited: (message: CometChat.BaseMessage) => {
        // getSentAt() is the ORIGINAL message's timestamp, which is what the notification
        // line was stored under — an edit does not mint a new one.
        const text = (message as CometChat.TextMessage).getText?.();
        if (typeof text !== 'string') return; // media edits carry no text to swap in
        void CometChatPushNotifications.reviseNotification(
          message.getConversationId(),
          message.getSentAt(),
          text,
        );
      },
    }),
  );

  return () => CometChat.removeMessageListener(LISTENER_ID);
}
