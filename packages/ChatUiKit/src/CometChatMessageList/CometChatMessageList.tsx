let __listenerIdCounter = 0;
import { CometChat } from "@cometchat/chat-sdk-react-native";
import { ClipboardPasteHandler } from "../shared/views/ClipboardPasteHandler/ClipboardPasteHandler";
import { applyRawFormatters } from "../shared/formatters/applyRawFormatters";
import React, {
  forwardRef,
  JSX,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Keyboard,
  NativeModules,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
  StyleSheet,
  StyleProp,
} from "react-native";
import { withoutMessagesAlreadyInList } from "./messageIdentity";
import { SwipeToReplyView } from "./SwipeToReplyView";
import { CometChatMessageEvents } from "../shared/events/CometChatMessageEvents";
import { CometChatConversationEvents } from "../shared/events/conversations";
import {
  CometChatMentionsFormatter,
  CometChatSoundManager,
  CometChatTextFormatter,
  CometChatUiKitConstants,
  CometChatUrlsFormatter,
  SuggestionItem,
} from "../shared";
import {
  MessageBubbleAlignmentType,
  MessageListAlignmentType,
} from "../shared/base/Types";
import {
  CallTypeConstants,
  CometChatCustomMessageTypes,
  GroupsConstants,
  MessageCategoryConstants,
  MessageOptionConstants,
  MessageReceipt,
  MessageStatusConstants,
  MessageTypeConstants,
  ReceiverTypeConstants,
  ViewAlignment,
} from "../shared/constants/UIKitConstants";
import { CometChatUIEventHandler } from "../shared/events/CometChatUIEventHandler/CometChatUIEventHandler";
import { MessageEvents } from "../shared/events/messages";
import { ChatConfigurator } from "../shared/framework/ChatConfigurator";
import { deepClone, deepMerge } from "../shared/helper/helperFunctions";
import { Icon, IconName } from "../shared/icons/Icon";
import { CometChatMessageTemplate } from "../shared/modals/CometChatMessageTemplate";
import { messageStatus } from "../shared/utils/CometChatMessageHelper";
import { groupMemberAddedRows } from "../shared/utils/groupMemberAddedRows";
import { selectLinkPreview } from "../shared/utils/linkPreviewSelection";
import { unescapeTypedMentionTokens } from "../shared/utils/mentionTokens";
import { CommonUtils } from "../shared/utils/CommonUtils";
import { sameMessageById, sameMessageByMuid } from "../shared/utils/messageIdentity";
import { nextCatchUpCursor } from "../shared/utils/catchUpCursor";
import { isRetryableFailedRow, resendFailedMessage, resendKindOf } from "../shared/utils/failedMessageRetry";
import { cloneRequestBuilder } from "../shared/utils/cloneRequestBuilder";
import { isOfflineOn, offlineSdk, sdkConnected } from "../shared/offline/gate";
import {
  findRowIndex,
  HeldReceipts,
  isNotConnectedError,
  cachedKeysOf,
  dropUnjoinedCachedPageDesc,
  newestServerId,
  onlyShownRows,
  reconcileServerPageDesc,
  removeRowDesc,
  upsertSortedDesc,
} from "../shared/offline/reconcile";
import {
  isOfflineUnsent,
  isSyncDelivered,
  offlineRenderKey,
  serverIdOf,
} from "../shared/offline/identity";
import {
  CacheResetEvent,
  MessageSyncEvent,
  MessagesUpdatedEvent,
  OfflineHub,
  SendStateEvent,
  ConversationSyncEvent,
  SyncFailedEvent,
} from "../shared/offline/OfflineHub";
import { fetchTwoPhase, readAroundTwoPhase, resolveTwoPhase } from "../shared/offline/twoPhase";
import { mediaActionSource, notifyMediaUnavailable } from "../shared/offline/media";
import { retryFailedMessage, sendKindOf } from "../shared/offline/send";
import { canRetryUnsent, deleteUnsentMessage, OFFLINE_OPTION_IDS, unsentActionsOf, unsentRowInfo } from "../shared/offline/unsentActions";
import { OFFLINE_STRING_KEYS, offlineMutationErrorText } from "../shared/offline/notices";
import { contractRowState, messageRowContractProps } from "../shared/offline/stateContract";
import { probeFrame } from "../shared/offline/frameProbe";
import { ConnectStateView, ConnectToLoadMore, OfflineNoticeView, useOfflineNotice } from "../shared/offline/OfflineViews";
import { CONTRACT_IDS } from "../shared/offline/stateContract";
import { CometChatBatchMediaContext, BatchMediaResult } from "../shared/utils/batchMediaContext";
import { CometChatUIKit } from "../shared/CometChatUiKit/CometChatUIKit";
import { CometChatNewMessageIndicator, CometChatReceipt, NewMessageIndicatorStyle } from "../shared/views";
import { CometChatAvatar } from "../shared/views/CometChatAvatar";
import { CometChatBadge } from "../shared/views/CometChatBadge";
import { CometChatDate } from "../shared/views/CometChatDate";
import { CometChatMessageBubble } from "../shared/views/CometChatMessageBubble";
import { getModerationStatus, ModerationBottomView, MimeErrorBottomView } from "../shared/utils/MessageUtils";
import { stripMarkdown } from "../shared/utils/MarkdownUtils";
import { CometChatReactions } from "../shared/views/CometChatReactions";
import { useTheme, useThemeInternal } from "../theme";
import { MessageSkeleton } from "./Skeleton";
import { ErrorEmptyView } from "../shared/views/ErrorEmptyView/ErrorEmptyView";
import { BubbleStyles, CometChatTheme } from "../theme/type";
import { ExtensionConstants } from "../extensions";
//@ts-ignore
import { getExtensionData } from "../shared/helper/functions";
import { DeepPartial } from "../shared/helper/types";
import {
  handleWebsocketMessage,
  setAIAssistantTools,
  setStreamSpeed,
  setQueueCompletionCallback,
  onConnected as streamOnConnected,
  onDisconnected as streamOnDisconnected,
  checkAndTriggerQueueCompletion,
  storeAIAssistantMessage,
} from "../shared/services/stream-message.service";
import { CometChatAIAssistantTools } from "../shared/modals/CometChatAIAssistantTools";
import { StreamMessage } from "../shared/modals";
import { internalMessageDataSource } from "../shared/framework/MessageDataSource";
import { useCometChatTranslation } from "../shared/resources/CometChatLocalizeNew";
import { useToast } from "../shared/helper/useToast";
import {
  applyEditedMessage,
  applyIncomingReply,
  applyOwnIncomingMessage,
  applySentMessage,
  getThreadIdFor,
  stampThreadSubscribed,
  toggleThreadSubscription,
} from "../shared/utils/ThreadSubscriptionHelper";
import { MessageModals } from "./components/MessageModals";
import { ReactionModals } from "./components/ReactionModals";
import { MessageOptionsSheet } from "./components/MessageOptionsSheet";
import { MessageListItem } from "./components/MessageListItem";
import { applyFilterToRequest, isAcceptedByFilter, isLiveMessageFiltered, MessageListFilter, readFilterFor } from "./messageListFilter";
import CometChatConversationStarter from "../shared/views/CometChatConversationStarter/CometChatConversationStarter";
import CometChatSmartReplies from "../shared/views/CometChatSmartReplies/CometChatSmartReplies";
import { PushPackage } from "../calls/PushPackage";
import {
  buildCallFromPNCallInfo,
  callStatusFromEndEvent,
  recallCall,
  rememberCall,
  PNCallInfoLike,
  PNCallLifecycleEventLike,
} from "../calls/PNCallInfo";
import {
  applyPinSaveAnswer,
  isPinned,
  isSaved,
  isPermissionError,
  isModerationPending,
  isCapError,
  isFeatureOffError,
  resolveCapLimit,
  pinMessage as sdkPinMessage,
  unpinMessage as sdkUnpinMessage,
  saveMessage as sdkSaveMessage,
  unsaveMessage as sdkUnsaveMessage,
  pinSaveNeedsConfirm,
  carryPinSaveAttrs,
} from "../shared/utils/PinSaveHelper";
import { pluralCountLabel } from "../shared/helper/pluralRules";
import { LayoutDirectionContext, directionStyle, useComponentLayoutDirection } from "../shared/helper/layoutDirection";
import { stripBidiControls } from "../shared/helper/textDirection";

let _defaultRequestBuilder: CometChat.MessagesRequestBuilder;
const AVERAGE_ITEM_LENGTH = 120;
const SMALL_LIST_THRESHOLD = 30;

/**
 * Module-level flag to skip auto-loading the last agent conversation.
 * Set to true by `skipNextAgentAutoLoad()` (called by "New Chat" button).
 * Consumed and cleared on the next message list mount.
 */
let _skipAgentAutoLoad = false;

/**
 * Call this before remounting the message list to prevent it from
 * auto-loading the last agent conversation. Used by the "New Chat" button
 * to ensure a fresh empty state on remount.
 */
export function skipNextAgentAutoLoad(): void {
  _skipAgentAutoLoad = true;
}
/**
 * Helper function to safely get message ID
 * Prevents "undefined is not a function" errors in release builds
 */
/** How long after a conversation-only sweep phase the list waits for a message phase (ON only). */
const COLD_SWEEP_SETTLE_MS = 2000;

/**
 * The least time between two older-page reads a scroll gesture at the "Connect to load more" footer
 * starts once the connection is back (UIK-READ-03): a scroll burst fires many events.
 */
const RETRY_ON_SCROLL_GAP_MS = 1000;

/** Reconnect, blocked "Connect to load more" edges (D84 rule 9): how often to look whether the reads in flight settled, and how long to wait. */
const EDGE_RELOAD_POLL_MS = 100;
const EDGE_RELOAD_MAX_WAIT_MS = 10000;

/**
 * The longest a jump or start-from-unread window stays "being positioned" (paging and the live
 * auto-scroll paused) if its scroll never reports back, e.g. the list unmounted or never laid out.
 */
const POSITIONING_MAX_MS = 6000;

/** How many messages after the anchor a jump or start-from-unread window reads. */
const AROUND_NEXT_PAGE_LIMIT = 15;

const safeGetId = (item: any): string | number | undefined => {
  return typeof item?.getId === 'function' ? item.getId() : item?.id;
};

/**
 * Helper function to safely get message MUID
 * Prevents "undefined is not a function" errors in release builds
 */
const safeGetMuid = (item: any): string | undefined => {
  return typeof item?.getMuid === 'function' ? item.getMuid() : item?.muid;
};



/**
 * Fetches a conversation if it exists, returning null for new users
 * who haven't exchanged any messages yet (ERR_CONVERSATION_NOT_ACCESSIBLE).
 */
async function getConversationIfExists(
  convId: string,
  conversationType: string
): Promise<CometChat.Conversation | null> {
  // Gate read once for this read. Offline ON: the two-phase form, so a chat opened by id offline
  // still finds its cached conversation (BEH-READ-32); OFF: today's Promise form.
  const offlineOn = isOfflineOn();
  try {
    if (offlineOn) {
      return await resolveTwoPhase<CometChat.Conversation>(
        (listener) => offlineSdk().getConversation(convId, conversationType, listener),
        "Conversation"
      );
    }
    return await CometChat.getConversation(convId, conversationType);
  } catch (e: any) {
    if (e?.code === "ERR_CONVERSATION_NOT_ACCESSIBLE") {
      return null;
    }
    throw e;
  }
}

/**
 * Batch state updates using requestAnimationFrame
 * It delays the callback until the next animation frame, 
 * so all state updates inside the callback happen together, 
 * just before the UI paints.
 */

function batchStateUpdates(callback: () => void): void {
  requestAnimationFrame(() => {
    callback();
  });
}


/**
 * Uses Inverted Flat List
 * Array needs to be reversed meaning the latest message will be at array[0]
 * New message will be appended to the beginning of the array
 * ScrollToBottom -> scrollToOffset({offset: 0}) (top of the list is visual bottom, remember that latest message is at array[0])
 * layoutHeight is the viewport or visible portion of the list
 * Intially when the list is loaded, offset 0 is the bottom most item of the visible area
 */

/**
 * Properties for rendering the CometChat message list component.
 */
export interface CometChatMessageListProps {
  /** Lays this component out `"ltr"` or `"rtl"`, overriding the kit's global `layoutDirection`. Not set = inherit. */
  layoutDirection?: "ltr" | "rtl";
  /**
   * ID of the parent message when rendering threaded messages.
   *
   * @deprecated Pass {@link CometChatMessageListProps.parentMessage} instead. An id cannot
   * answer "is this thread followed right now", so a reply arriving over the socket — which
   * carries no `threadSubscribed` flag — cannot be corrected from it. This prop is still
   * honoured when `parentMessage` is absent, and all existing scoping behaviour is
   * unchanged; it is a deprecation to document, not to remove.
   */
  parentMessageId?: string;
  /**
   * The parent message when rendering threaded messages. Supersedes
   * {@link CometChatMessageListProps.parentMessageId} — it scopes the list identically and
   * additionally acts as the thread's subscription authority, so each realtime reply can be
   * stamped from it (mention → subscribed; otherwise inherit the parent's state).
   *
   * Re-pass it when the parent updates, so the list reads a current flag.
   */
  parentMessage?: CometChat.BaseMessage;
  /**
   * The user object associated with the message list.
   */
  user?: CometChat.User;
  /**
   * The group object associated with the message list.
   */
  group?: CometChat.Group;
  /**
   * A component to display when there are no messages.
   */
  EmptyView?: () => JSX.Element;
  /**
   * A component to display when an error occurs.
   */
  ErrorView?: () => JSX.Element;
  /**
   * Flag to hide the error view.
   */
  hideError?: boolean;
  /**
   * A component to display while messages are loading.
   */
  LoadingView?: () => JSX.Element;
  /**
   * Flag to hide read receipts.
   */
  receiptsVisibility?: boolean;
  /**
   * Flag to disable sound for incoming messages. The send sound belongs to the composer
   * (its disableSoundForOutgoingMessages / customSoundForOutgoingMessage props).
   */
  disableSoundForMessages?: boolean;
  /**
   * Custom sound URL for incoming messages.
   */
  customSoundForMessages?: string;
  /**
   * Hides moderation status UI (bottom view) and suppresses moderation toasts.
   */
  hideModerationStatus?: boolean;
  /**
   * Alignment type for the message list.
   */
  alignment?: MessageListAlignmentType;
  /**
   * Flag to show or hide the user's avatar.
   */
  avatarVisibility?: boolean;
  /**
   * Function that returns a custom string representation for a message's date.
   *
   * @param message - The base message object.
   * @returns A string representing the custom date.
   */
  datePattern?: (message: CometChat.BaseMessage) => string;
  /**
   * Function that returns a custom date separator string based on a timestamp.
   *
   * @param date - The timestamp (in milliseconds).
   * @returns A string representing the date separator.
   */
  dateSeparatorPattern?: (date: number) => string;
  /**
   * An array of message templates for rendering custom message types.
   */
  templates?: Array<CometChatMessageTemplate>;
  /**
   * An array of message templates for rendering custom message types.
   */
  addTemplates?: Array<CometChatMessageTemplate>;
  /**
   * Builder for constructing a request to fetch messages.
   */
  messageRequestBuilder?: CometChat.MessagesRequestBuilder;
  /**
   * If true, the message list will scroll to the bottom when new messages arrive.
   */
  scrollToBottomOnNewMessages?: boolean;
  /**
   * If true, the "Mark as Unread" option will be shown in the message options.
   * @defaultValue false
   */
  showMarkAsUnreadOption?: boolean;
  /**
   * If true, the message list will start from the first unread message.
   * @defaultValue false
   */
  startFromUnreadMessages?: boolean;
  /**
   * Custom component to render the "New Messages" indicator.
   */
  NewMessageIndicatorView?: React.ComponentType<any>;
  /**
   * Custom styles for the "New Messages" indicator.
   */
  newMessageIndicatorStyle?: NewMessageIndicatorStyle;
  /**
   * Text to display in the "New Messages" indicator.
   */
  newMessageIndicatorText?: string;
  /**
   * Callback invoked when the thread replies view is pressed.
   *
   * @param messageObject - The message object triggering the event.
   * @param messageBubbleView - A function that returns the message bubble view component.
   */
  onThreadRepliesPress?: (
    messageObject: CometChat.BaseMessage,
    messageBubbleView: () => JSX.Element | null
  ) => void;
  /**
   * Custom header view component.
   *
   * @param props - The props object containing user, group, and identifiers.
   * @returns A JSX element representing the header.
   */
  HeaderView?: ({
    user,
    group,
    id,
  }: {
    user?: CometChat.User;
    group?: CometChat.Group;
    id?: { uid?: string; guid?: string; parentMessageId?: string };
  }) => JSX.Element;
  /**
   * Custom footer view component.
   *
   * @param props - The props object containing user, group, and identifiers.
   * @returns A JSX element representing the footer.
   */
  FooterView?: ({
    user,
    group,
    id,
  }: {
    user?: CometChat.User;
    group?: CometChat.Group;
    id?: { uid?: string; guid?: string; parentMessageId?: string };
  }) => JSX.Element;
  /**
   * Callback to handle errors.
   *
   * @param e - The error object from CometChat.
   */
  onError?: (e: CometChat.CometChatException) => void;
  /**
   * Callback invoked on back navigation.
   */
  onBack?: () => void;
  /**
   * Collection of text formatter classes to apply custom formatting.
   *
   * @type {Array<CometChatMentionsFormatter | CometChatUrlsFormatter | CometChatTextFormatter>}
   */
  textFormatters?: Array<
    CometChatMentionsFormatter | CometChatUrlsFormatter | CometChatTextFormatter
  >;
  /**
   * Callback invoked when a reaction is pressed.
   *
   * @param reaction - The reaction count object.
   * @param messageObject - The message object.
   */
  onReactionPress?: (
    reaction: CometChat.ReactionCount,
    messageObject: CometChat.BaseMessage
  ) => void;
  /**
   * Callback invoked when a reaction is long pressed.
   *
   * @param reaction - The reaction count object.
   * @param messageObject - The message object.
   */
  onReactionLongPress?: (
    reaction: CometChat.ReactionCount,
    messageObject: CometChat.BaseMessage
  ) => void;
  /**
   * Callback invoked when an item in the reaction list is pressed.
   *
   * @param messageReaction - The message reaction object.
   * @param messageObject - The message object.
   */
  onReactionListItemPress?: (
    messageReaction: CometChat.Reaction,
    messageObject: CometChat.BaseMessage
  ) => void;
  /**
   * Custom styles for the message list component.
   */
  style?: DeepPartial<CometChatTheme["messageListStyles"]>;
  /**
   * Builder for constructing a request to fetch reactions.
   */
  reactionsRequestBuilder?: CometChat.ReactionsRequestBuilder;
  /**
   * Callback invoked when the add reaction button is pressed.
   */
  onAddReactionPress?: () => void;
  /**
   * List of quick reactions.
   *
   * @type {[string, string?, string?, string?, string?]}
   */
  quickReactionList?: [string, string?, string?, string?, string?];
  /**
   * Callback to handle errors.
   *
   * @param messageList - Array of CometChat.BaseMessage
   */
  onLoad?: (messageList: CometChat.BaseMessage[]) => void;
  /**
   * Callback to handle errors.
   *
   * @param messageList - Array of CometChat.BaseMessage
   */
  onEmpty?: () => void;
  /**
   * Flag to hide the reply option
   */
  hideReplyOption?: boolean;
  /**
   * DD §9 — message-list attachment rendering. `true` (default): new per-type bubbles that render
   * 1..N attachments (including a single one). `false`: the deprecated single-attachment bubbles
   * (set this only to keep legacy single-bubble styling for messages that carry one attachment).
   */
  enableMultipleAttachments?: boolean;
  /**
   * Flag to hide the reply in thread option
   */
  hideReplyInThreadOption?: boolean;
  /**
   * Flag to hide the follow/unfollow thread option. Independent of the thread
   * header's own control — an integrator may legitimately want one surface and
   * not the other. Both are additionally subject to the feature gate
   * (`ThreadSubscriptionConfig.setEnabled`), which is off by default.
   */
  hideThreadSubscriptionOption?: boolean;
  /**
   * Flags to hide the Pin / Unpin / Save / Unsave options (design doc §6.7).
   *
   * One flag per option rather than one per pair, because hiding half of a pair is a real
   * configuration: a read-only pinned list is "pin, never unpin from here", and an
   * integrator curating pins centrally wants Unpin gone while Pin stays.
   *
   * These are ANDed with the server's own answer — CometChatUIKit resolves
   * `isPinMessageEnabled()` / `isSaveMessageEnabled()` on login, and an app whose plan has
   * the feature off hides the options whatever these say. Turning a flag off here is an
   * integrator's choice on top of that, never a way to switch the feature on.
   */
  hidePinMessageOption?: boolean;
  hideUnpinMessageOption?: boolean;
  hideSaveMessageOption?: boolean;
  hideUnsaveMessageOption?: boolean;
  /**
   * Flag to hide the share message option
   */
  hideShareMessageOption?: boolean;
  /**
   * Flag to hide the edit message option
   */
  hideEditMessageOption?: boolean;
  /**
   * Flag to hide the translate message option
   */
  hideTranslateMessageOption?: boolean;
  /**
   * Flag to hide the delete message option
   */
  hideDeleteMessageOption?: boolean;
  /**
   * Flag to hide the react to message option
   */
  hideReactionOption?: boolean;
  /**
   * Flag to hide the message privately option
   */
  hideMessagePrivatelyOption?: boolean;
  /**
   * Flag to hide the copy message option
   */
  hideCopyMessageOption?: boolean;
  /**
   * Flag to hide the message info option
   */
  hideMessageInfoOption?: boolean;
  /**
   * Flag to hide the "Flag Message" option from the actions menu
   */
  hideFlagMessageOption?: boolean;
  /**
   * Flag to hide the remark text area in the flag dialog
   */
  hideFlagRemarkField?: boolean;
  /**
   * Flag to hide group action messages
   */
  hideGroupActionMessages?: boolean;
  /**
   * Offline support: hide the one-line notices (unsent message removed, queue full, messages not
   * sent, cache rebuilt). Has no effect with offline off. Default `false`.
   */
  hideOfflineNotices?: boolean;
  /**
   * Flag to hide the timestamp on message bubbles
   */
  hideTimestamp?: boolean;
  /**
   * Array of suggested messages for AI agent empty view (only applies to @agentic users)
   */
  suggestedMessages?: Array<string>;
  /**
   * Flag to hide suggested messages in AI agent empty view (only applies to @agentic users)
   */
  hideSuggestedMessages?: boolean;
  /**
   * Custom AI agent greeting view (only applies to @agentic users)
   */
  emptyChatGreetingView?: React.ReactNode;
  /**
   * Custom AI agent intro message view (only applies to @agentic users)
   */
  emptyChatIntroMessageView?: React.ReactNode;
  /**
   * Custom AI agent image/avatar view (only applies to @agentic users)
   */
  emptyChatImageView?: React.ReactNode;
  /**
   * Callback when suggested message is clicked (only applies to @agentic users)
   */
  onSuggestedMessageClick?: (suggestion: string) => void;
  /**
   * When true, shows AI-generated conversation starters when the message list is empty.
   */
  showConversationStarters?: boolean;
  /**
   * When true, shows AI-generated smart reply chips above the composer after a new message arrives.
   */
  showSmartReplies?: boolean;
  /**
   * Custom AI assistant tools with action functions (only applies to @agentic users)
   */
  aiAssistantTools?: CometChatAIAssistantTools;
  /**
   * Controls the speed of AI message streaming (only applies to @agentic users)
   */
  streamingSpeed?: number;
  /**
   * Message ID to navigate to and highlight in the message list.
   * When provided, the message list will fetch messages around this ID and scroll to it.
   */
  goToMessageId?: string;
  /**
   * Search keyword to highlight in message text.
   * When provided, matching text in messages will be highlighted.
   */
  searchKeyword?: string;
  /**
   * @internal
   * Flag to indicate if the user navigated from search results.
   * When true, this modifies the message list behavior for better search navigation UX:
   * - The target message from search is highlighted with a temporary animation
   * - The "New Messages" indicator is suppressed to avoid visual clutter
   * - When startFromUnreadMessages is enabled, prevents automatic marking of messages as read
   *   to preserve unread status for user reference
   * This ensures users can easily find their searched message without UI distractions
   * and maintain their unread message state for later review.
   */
  navigatedFromSearch?: boolean;
  /**
   * If true, the message list will automatically load the most recent agent conversation
   * on mount (only applies to @agentic users). When false or omitted, a new agent chat
   * is started each time (current default behavior).
   * @defaultValue false
   */
  loadLastAgentConversation?: boolean;
}

/**
 * Interface defining the actions for managing a CometChat message list.
 */
export interface CometChatMessageListActionsInterface {
  /**
   * Adds a new message to the message list.
   *
   * @param messageObject - The message object to be added.
   */
  addMessage: (messageObject: object) => void;

  /**
   * Updates an existing message in the message list.
   *
   * @param messageObject - The base message object containing updated data.
   * @param withMuid - A flag indicating whether to update the message with a MUID.
   */
  updateMessage: (messageObject: CometChat.BaseMessage, withMuid: boolean) => void;

  /**
   * Removes a message from the message list.
   *
   * @param messageObject - The base message object to be removed.
   */
  removeMessage: (messageObject: CometChat.BaseMessage) => void;

  /**
   * Permanently deletes a message from the message list.
   *
   * @param messageObject - The base message object to be deleted.
   */
  deleteMessage: (messageObject: CometChat.BaseMessage) => void;

  /**
   * Scrolls the message list to the bottom.
   */
  scrollToBottom: () => void;

  /**
   * Creates an action message.
   *
   * @remarks
   * TODO: Clarify the purpose and the appropriate usage of this method.
   */
  createActionMessage: () => void;

  /**
   * Updates the receipt information of a message.
   *
   * @param message - The base message object whose receipt is to be updated.
   */
  updateMessageReceipt: (message: CometChat.BaseMessage) => void;
}

// ---------------------------------------------------------------------------
// §8.3a — Batch grouping helpers. After the §7 fan-out, one user "send" becomes
// N single-kind messages sharing metadata.batchId. Consecutive messages from the
// same sender that share a batchId render as ONE visual group: a single avatar on
// the group's first (top/oldest) member and a single receipt+timestamp on the last
// (bottom/newest) member. Pure functions (no closures) — safe to reuse anywhere.
// ---------------------------------------------------------------------------
function getMessageBatchId(m: any): string | number | null {
  try {
    const md = m?.getMetadata?.();
    const id = md?.batchId;
    return id === undefined || id === null || id === "" ? null : id;
  } catch {
    return null;
  }
}

/** True when both messages belong to the SAME batch (same non-empty batchId) AND the same sender. */
function isSameBatchGroup(a: any, b: any): boolean {
  if (!a || !b) return false;
  const ba = getMessageBatchId(a);
  const bb = getMessageBatchId(b);
  if (ba == null || bb == null || ba !== bb) return false;
  const ua = a.getSender?.()?.getUid?.();
  const ub = b.getSender?.()?.getUid?.();
  return !!ua && ua === ub;
}

function getMessageBatchIndex(m: any): number {
  try {
    const bi = m?.getMetadata?.()?.batchIndex;
    return typeof bi === "number" ? bi : 0;
  } catch {
    return 0;
  }
}

/**
 * §8.3a — enforce the sender's order within a batch on the RECEIVE side. Each kind fans out
 * into an INDEPENDENT async upload, so a small file can arrive (and be stored by the server)
 * before a large image — which would show Files above Images. We reorder each CONTIGUOUS run
 * of same-batch messages by `batchIndex` from metadata. The list is inverted (index 0 = newest
 * / bottom) and a higher batchIndex was sent later, so a run is ordered DESCENDING by batchIndex
 * (last-sent at the bottom). Non-batch messages and the overall message order are untouched.
 * Returns the SAME array reference when nothing needed reordering (keeps the memo stable).
 */
function orderBatchRuns(messages: any[]): any[] {
  if (!Array.isArray(messages) || messages.length < 2) return messages;
  const result = messages.slice();
  let changed = false;
  let i = 0;
  while (i < result.length) {
    if (getMessageBatchId(result[i]) == null) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < result.length && isSameBatchGroup(result[j + 1], result[i])) j++;
    if (j > i) {
      const run = result.slice(i, j + 1);
      const sorted = run.slice().sort((a, b) => getMessageBatchIndex(b) - getMessageBatchIndex(a));
      let runChanged = false;
      for (let k = 0; k < run.length; k++) {
        if (run[k] !== sorted[k]) { runChanged = true; break; }
      }
      if (runChanged) {
        result.splice(i, run.length, ...sorted);
        changed = true;
      }
    }
    i = j + 1;
  }
  return changed ? result : messages;
}

export const CometChatMessageList = memo(
  forwardRef<CometChatMessageListActionsInterface, CometChatMessageListProps>(
    (props: CometChatMessageListProps, ref) => {
      const {
        parentMessageId: parentMessageIdProp,
        parentMessage,
        user,
        group,
        EmptyView,
        ErrorView,
        hideError,
        LoadingView,
        receiptsVisibility = true,
        disableSoundForMessages,
        customSoundForMessages,
        hideModerationStatus = false,
        alignment = "standard",
        avatarVisibility = true,
        datePattern,
        dateSeparatorPattern,
        templates = [],
        messageRequestBuilder,
        scrollToBottomOnNewMessages = false,
        onThreadRepliesPress,
        HeaderView,
        FooterView,
        onError,
        onBack,
        reactionsRequestBuilder,
        textFormatters,
        onReactionPress: onReactionPressFromProp,
        onReactionLongPress: onReactionLongPressFromProp,
        onReactionListItemPress: onReactionListItemPressProp,
        style,
        onAddReactionPress,
        quickReactionList,
        addTemplates = [],
        onLoad,
        onEmpty,
        enableMultipleAttachments = true,
        hideReplyOption: propHideReplyOption = false,
        hideReplyInThreadOption: propHideReplyInThreadOption = false,
        hideThreadSubscriptionOption = false,
        hidePinMessageOption = false,
        hideUnpinMessageOption = false,
        hideSaveMessageOption = false,
        hideUnsaveMessageOption = false,
        hideShareMessageOption: propHideShareMessageOption = false,
        hideEditMessageOption: propHideEditMessageOption = false,
        hideTranslateMessageOption: propHideTranslateMessageOption = false,
        hideDeleteMessageOption: propHideDeleteMessageOption = false,
        hideReactionOption: propHideReactionOption = false,
        hideMessagePrivatelyOption: propHideMessagePrivatelyOption = false,
        hideCopyMessageOption: propHideCopyMessageOption = false,
        hideMessageInfoOption: propHideMessageInfoOption = false,
        hideGroupActionMessages: propHideGroupActionMessages = false,
        hideOfflineNotices = false,
        hideTimestamp = false,
        suggestedMessages = [],
        hideSuggestedMessages = false,
        emptyChatGreetingView,
        emptyChatIntroMessageView,
        emptyChatImageView,
        onSuggestedMessageClick,
        showConversationStarters = false,
        showSmartReplies = false,
        aiAssistantTools,
        streamingSpeed = 30,
        goToMessageId,
        searchKeyword,
        navigatedFromSearch = false,
        hideFlagRemarkField,
        hideFlagMessageOption: propHideFlagMessageOption = false,
        showMarkAsUnreadOption = false,//change it to false default is false
        startFromUnreadMessages = false,//change it to false default is false
        NewMessageIndicatorView,
        newMessageIndicatorStyle,
        newMessageIndicatorText,
        loadLastAgentConversation = false,
      } = props;
      // ENG-41333: own setting → enclosing component → global; drives the root and the context.
      const direction = useComponentLayoutDirection(props.layoutDirection);

      // §5.6 — `parentMessage` supersedes `parentMessageId`, and the id is derived from it so
      // every existing scoping path below is untouched. The deprecated prop is still honoured
      // when the object is absent, so old callers keep working exactly as before.
      const parentMessageId = useMemo(
        () =>
          parentMessage?.getId?.() != null
            ? String(parentMessage.getId())
            : parentMessageIdProp,
        [parentMessage, parentMessageIdProp]
      );

      // Helper to check if user is agentic - memoized as boolean for performance
      const isAgenticUser = useMemo(() => {
        return user?.getRole?.() === "@agentic";
      }, [user]);

      // hiding props for @agentic users
      const hideReplyOption = isAgenticUser ? true : propHideReplyOption;
      const hideReplyInThreadOption = isAgenticUser ? true : propHideReplyInThreadOption;
      const hideShareMessageOption = isAgenticUser ? true : propHideShareMessageOption;
      const hideEditMessageOption = isAgenticUser ? true : propHideEditMessageOption;
      const hideTranslateMessageOption = isAgenticUser ? true : propHideTranslateMessageOption;
      const hideDeleteMessageOption = isAgenticUser ? true : propHideDeleteMessageOption;
      const hideReactionOption = isAgenticUser ? true : propHideReactionOption;
      const hideMessagePrivatelyOption = isAgenticUser ? true : propHideMessagePrivatelyOption;
      const hideCopyMessageOption = isAgenticUser ? true : propHideCopyMessageOption;
      const hideMessageInfoOption = isAgenticUser ? true : (propHideMessageInfoOption || !receiptsVisibility);
      const hideGroupActionMessages = isAgenticUser ? true : propHideGroupActionMessages;
      const hideFlagMessageOption = isAgenticUser ? true : propHideFlagMessageOption;
      const hideMarkAsUnreadOption = (isAgenticUser || !!parentMessageId) ? true : !showMarkAsUnreadOption;//hide for threads and agentic users

      const effectiveHideModeration = hideModerationStatus;
      const groupListenerId = "group_" + Date.now() + "_" + (++__listenerIdCounter);
      const uiEventListener = "uiEvent_" + Date.now() + "_" + (++__listenerIdCounter);
      const callEventListener = "callEvent_" + Date.now() + "_" + (++__listenerIdCounter);
      const uiEventListenerShow = "uiEvent_show_" + Date.now() + "_" + (++__listenerIdCounter);
      const uiEventListenerHide = "uiEvent_hide_" + Date.now() + "_" + (++__listenerIdCounter);
      const connectionListenerId = "connectionListener_" + Date.now() + "_" + (++__listenerIdCounter);
      const messageEventListener = "messageEvent_" + Date.now() + "_" + (++__listenerIdCounter);
      const groupEventListener = "groupEvent_" + Date.now() + "_" + (++__listenerIdCounter);
      const streamListenerId = "agent_" + Date.now() + "_" + (++__listenerIdCounter);
      const deleteItem = useRef<CometChat.BaseMessage>(undefined);
      const shouldSuppressHighlightRef = useRef(false);
      const { showToast, ToastElement } = useToast();
      // The types and categories this list loads (an integrator builder's own when it sets them):
      // every other read (newer page, around a message, latest) and every live or swept message
      // passes the same filter (ENG-58774). `null` = no filter.
      const sweepFilterRef = useRef<MessageListFilter | null>(null);
      /**
       * The filter for the list's extra reads (newer page, around a message, first unread): the
       * integrator builder's own when there is one, else the list's, the kit defaults filling gaps.
       */
      const readFilter = (): MessageListFilter | null =>
        readFilterFor(sweepFilterRef.current, !!messageRequestBuilder, {
          types: ChatConfigurator.dataSource.getAllMessageTypes(),
          categories: ChatConfigurator.dataSource.getAllMessageCategories(),
        });

      useLayoutEffect(() => {
        // For agent chats (non-thread), don't set up message request builder
        if (isAgenticUser && !parentMessageId) {
          msgRequestBuilder.current = null as any;
          sweepFilterRef.current = null;
          return;
        }

        if (user) {
          _defaultRequestBuilder = new CometChat.MessagesRequestBuilder()
            .setLimit(30)
            .setTags([])
            .setUID(user.getUid());
        } else if (group) {
          _defaultRequestBuilder = new CometChat.MessagesRequestBuilder()
            .setLimit(30)
            .setTags([])
            .setGUID(group.getGuid());
        }


        _defaultRequestBuilder.setTypes(ChatConfigurator.dataSource.getAllMessageTypes());
        _defaultRequestBuilder.setCategories(ChatConfigurator.dataSource.getAllMessageCategories());


        //updating users request builder
        let _updatedCustomRequestBuilder = _defaultRequestBuilder;
        if (messageRequestBuilder) {
          _updatedCustomRequestBuilder = messageRequestBuilder;
          if (user)
            _updatedCustomRequestBuilder = _updatedCustomRequestBuilder.setUID(user.getUid());
          if (group)
            _updatedCustomRequestBuilder = _updatedCustomRequestBuilder.setGUID(group.getGuid());
          const own: any = messageRequestBuilder;
          sweepFilterRef.current = {
            types: Array.isArray(own.types) && own.types.length ? own.types : null,
            categories: Array.isArray(own.categories) && own.categories.length ? own.categories : null,
          };
        } else {
          _updatedCustomRequestBuilder.hideReplies(true);
          if (user)
            _updatedCustomRequestBuilder = _updatedCustomRequestBuilder.setUID(user.getUid());
          if (group)
            _updatedCustomRequestBuilder = _updatedCustomRequestBuilder.setGUID(group.getGuid());
          if (parentMessageId) {
            _updatedCustomRequestBuilder = _updatedCustomRequestBuilder.setParentMessageId(
              parseInt(parentMessageId)
            );
            if (isAgenticUser) {
              _updatedCustomRequestBuilder.hideReplies(false);
              _updatedCustomRequestBuilder.withParent(true);
            }
          }
          let types: any[] = [],
            categories: any[] = [];
          if (templates.length) {
            types = templates.map((template) => template.type);
            categories = templates.map((template) => template.category);
          } else {
            types = ChatConfigurator.dataSource.getAllMessageTypes();
            categories = ChatConfigurator.dataSource.getAllMessageCategories();
            if (addTemplates.length) {
              types.push(...addTemplates.map((template) => template.type));
              categories.push(...addTemplates.map((template) => template.category));
            }
          }

          if (hideGroupActionMessages) {
            types = types.filter((type) => type !== MessageTypeConstants.groupMember);
          }
          _updatedCustomRequestBuilder = _updatedCustomRequestBuilder.setTypes(types);
          _updatedCustomRequestBuilder = _updatedCustomRequestBuilder.setCategories(categories);
          sweepFilterRef.current = { types, categories };
        }

        msgRequestBuilder.current = _updatedCustomRequestBuilder;
      }, [hideGroupActionMessages, isAgenticUser, parentMessageId]);

      const theme = useTheme();
      const themeInternal = useThemeInternal();
      const themeMode = themeInternal.mode; // 'light' or 'dark' - used for FlatList extraData
      const { t, language } = useCometChatTranslation();

      const mergedTheme: CometChatTheme = useMemo(() => {
        const themeClone = deepClone(theme);
        themeClone.messageListStyles = deepMerge(theme.messageListStyles, style ?? {});
        return themeClone;
      }, [theme, style]);

      const overridenBubbleStyles = useMemo(() => {
        const styleCache = new Map();
        const outgoingBubbleStyles = mergedTheme.messageListStyles.outgoingMessageBubbleStyles;
        const incomingBubbleStyles = mergedTheme.messageListStyles.incomingMessageBubbleStyles;

        styleCache.set(MessageTypeConstants.text, {
          incoming: deepMerge(incomingBubbleStyles, incomingBubbleStyles.textBubbleStyles ?? {}),
          outgoing: deepMerge(outgoingBubbleStyles, outgoingBubbleStyles.textBubbleStyles ?? {}),
        });

        styleCache.set(MessageTypeConstants.image, {
          incoming: deepMerge(incomingBubbleStyles, incomingBubbleStyles.imageBubbleStyles ?? {}),
          outgoing: deepMerge(outgoingBubbleStyles, outgoingBubbleStyles.imageBubbleStyles ?? {}),
        });

        const fileIncoming = deepMerge(incomingBubbleStyles, incomingBubbleStyles.fileBubbleStyles ?? {});
        if (fileIncoming.containerStyle) Object.assign(fileIncoming.containerStyle, { height: undefined });
        const fileOutgoing = deepMerge(outgoingBubbleStyles, outgoingBubbleStyles.fileBubbleStyles ?? {});
        if (fileOutgoing.containerStyle) Object.assign(fileOutgoing.containerStyle, { height: undefined });

        styleCache.set(MessageTypeConstants.file, {
          incoming: fileIncoming,
          outgoing: fileOutgoing,
        });

        const audioIncoming = deepMerge(incomingBubbleStyles, incomingBubbleStyles.audioBubbleStyles ?? {});
        if (audioIncoming.containerStyle) Object.assign(audioIncoming.containerStyle, { height: undefined });
        const audioOutgoing = deepMerge(outgoingBubbleStyles, outgoingBubbleStyles.audioBubbleStyles ?? {});
        if (audioOutgoing.containerStyle) Object.assign(audioOutgoing.containerStyle, { height: undefined });

        styleCache.set(MessageTypeConstants.audio, {
          incoming: audioIncoming,
          outgoing: audioOutgoing,
        });

        styleCache.set(MessageTypeConstants.messageDeleted, {
          incoming: deepMerge(
            incomingBubbleStyles,
            mergedTheme.deletedBubbleStyles ?? {},
            incomingBubbleStyles.deletedBubbleStyles ?? {}
          ),
          outgoing: deepMerge(
            outgoingBubbleStyles,
            mergedTheme.deletedBubbleStyles ?? {},
            outgoingBubbleStyles.deletedBubbleStyles ?? {}
          ),
        });

        styleCache.set(MessageTypeConstants.sticker, {
          incoming: deepMerge(incomingBubbleStyles, incomingBubbleStyles.stickerBubbleStyles ?? {}),
          outgoing: deepMerge(outgoingBubbleStyles, outgoingBubbleStyles.stickerBubbleStyles ?? {}),
        });

        styleCache.set(MessageTypeConstants.document, {
          incoming: deepMerge(
            incomingBubbleStyles,
            incomingBubbleStyles.collaborativeBubbleStyles ?? {}
          ),
          outgoing: deepMerge(
            outgoingBubbleStyles,
            outgoingBubbleStyles.collaborativeBubbleStyles ?? {}
          ),
        });

        styleCache.set(CometChatCustomMessageTypes.meeting, {
          incoming: deepMerge(
            incomingBubbleStyles,
            incomingBubbleStyles.meetCallBubbleStyles ?? {}
          ),
          outgoing: deepMerge(
            outgoingBubbleStyles,
            outgoingBubbleStyles.meetCallBubbleStyles ?? {}
          ),
        });

        styleCache.set(MessageTypeConstants.whiteboard, {
          incoming: deepMerge(
            incomingBubbleStyles,
            incomingBubbleStyles.collaborativeBubbleStyles ?? {}
          ),
          outgoing: deepMerge(
            outgoingBubbleStyles,
            outgoingBubbleStyles.collaborativeBubbleStyles ?? {}
          ),
        });

        styleCache.set(MessageTypeConstants.video, {
          incoming: deepMerge(incomingBubbleStyles, incomingBubbleStyles.videoBubbleStyles ?? {}),
          outgoing: deepMerge(outgoingBubbleStyles, outgoingBubbleStyles.videoBubbleStyles ?? {}),
        });

        styleCache.set(MessageTypeConstants.poll, {
          incoming: deepMerge(incomingBubbleStyles, incomingBubbleStyles.pollBubbleStyles ?? {}),
          outgoing: deepMerge(outgoingBubbleStyles, outgoingBubbleStyles.pollBubbleStyles ?? {}),
        });

        styleCache.set(GroupsConstants.ACTION_TYPE_GROUPMEMBER, {
          incoming: mergedTheme.messageListStyles.groupActionBubbleStyles,
          outgoing: mergedTheme.messageListStyles.groupActionBubbleStyles,
        });

        styleCache.set(ExtensionConstants.linkPreview, {
          incoming: deepMerge(
            incomingBubbleStyles,
            incomingBubbleStyles.linkPreviewBubbleStyles ?? {}
          ),
          outgoing: deepMerge(
            outgoingBubbleStyles,
            outgoingBubbleStyles.linkPreviewBubbleStyles ?? {}
          ),
        });

        styleCache.set(MessageTypeConstants.assistant, {
          incoming: deepMerge(
            incomingBubbleStyles,
            incomingBubbleStyles.assistantBubbleStyles ?? {}
          ),
        });

        styleCache.set(CometChatUiKitConstants.streamMessageTypes.run_started, {
          incoming: deepMerge(
            incomingBubbleStyles,
            incomingBubbleStyles.assistantBubbleStyles ?? {}
          ),
        });

        styleCache.set(CometChatUiKitConstants.streamMessageTypes.run_finished, {
          incoming: deepMerge(
            incomingBubbleStyles,
            incomingBubbleStyles.assistantBubbleStyles ?? {}
          ),
        });

        styleCache.set(CometChatUiKitConstants.streamMessageTypes.text_message_content, {
          incoming: deepMerge(
            incomingBubbleStyles,
            incomingBubbleStyles.assistantBubbleStyles ?? {}
          ),
        });

        return styleCache;
      }, [mergedTheme]);

      // refs
      const currentScrollPosition = useRef({
        y: null,
        scrollViewHeight: 0,
        layoutHeight: 0,
        contentHeight: 0,
      });
      const messagesLength = useRef(0); // Tracks total message count to detect additions/updates
      const prevMessagesLength = useRef(0); // Tracks previous message count to handle scroll position adjustments when loading history
      const messageListRef = useRef<FlatList | null>(null); // Reference to the FlatList for programmatic scrolling
      const loggedInUser = useRef<CometChat.User | null>(null); // Stores current user to check sender identity (me vs others)
      const messageRequest = useRef<CometChat.MessagesRequest | null>(null); // Manages pagination state for fetching messages
      const messagesContentListRef = useRef<any[]>([]); // "Main Stage": Source of Truth for visible messages. Kept in sync with state to handle real-time updates without closure staleness.
      const temporaryMessageListRef = useRef<any[]>([]); // "Waiting Room": Buffer for new messages arriving while scrolled up. Prevents UI jumps/insertions while reading history.

      const msgRequestBuilder = useRef<CometChat.MessagesRequestBuilder>(undefined);
      const lastMessageDate = useRef(Date.now());

      // states
      const [messagesList, setMessagesList] = useState<any[]>([]);      
      const [listState, setListState] = useState(
        isAgenticUser && !parentMessageId
          ? (loadLastAgentConversation && !_skipAgentAutoLoad ? "loading" : "loaded")
          : "loading"
      );
      const [loadingMessages, setLoadingMessages] = useState(false);
      /** this is required to prevent duplicate api calls. Cannot use state for this since this is being used in scrollHandler  **/
      const loadingMessagesRef = useRef(false);
      const loadingPrevMessagesRef = useRef(false);
      // State for showing loading when navigating to far messages
      const [navigationLoading, setNavigationLoading] = useState(false);
      // State for showing loading when scrolling to searched messages
      const [scrollLoading, setScrollLoading] = useState(false);
      // State for showing bottom loading indicator when fetching next messages
      const [bottomLoading, setBottomLoading] = useState(false);
      const [unreadCount, setUnreadCount] = useState<number>(0);
      const [showSmartRepliesView, setShowSmartRepliesView] = useState(false);
      const [smartRepliesKey, setSmartRepliesKey] = useState('');
      const latestReceivedMessageRef = useRef<CometChat.BaseMessage | null>(null);
      const [showMessageOptions, setShowMessageOptions] = useState<any[]>([]);
      const [ExtensionsComponent, setExtensionsComponent] = useState<JSX.Element | null>(null);
      const [CustomListHeader, setCustomListHeader] = useState<any>(null);
      // State to track new message indicator visibility
      const [newMessageIndicatorId, setNewMessageIndicatorId] = useState<string | null>(null);
      // State to track if user has manually marked messages as unread
      const [hasManuallyMarkedUnread, setHasManuallyMarkedUnread] = useState<boolean>(false);
      // The current value for reads started from an older render's closure (the mount effect, a
      // memoized callback): a first-page mark must not undo the user's own "mark as unread".
      const hasManuallyMarkedUnreadRef = useRef(false);
      hasManuallyMarkedUnreadRef.current = hasManuallyMarkedUnread;
      // Set once this mount's chat has opened (its first page or its anchored window shown). Later
      // reads that empty and refill the list (a gap rebuild, "scroll to latest") are not an opening.
      const chatOpenedRef = useRef(false);
      // Bumped when the list unmounts or its chat changes: an empty first page's conversation lookup
      // started for the chat left behind must not mark anything read when it answers (ENG-58774).
      const chatLookupGenRef = useRef(0);
      useEffect(
        () => () => {
          chatLookupGenRef.current++;
        },
        [user?.getUid(), group?.getGuid()]
      );
      const [messageInfo, setMessageInfo] = useState(false);
      const [showReportDialog, setShowReportDialog] = useState(false);
      const [ongoingCallView, setOngoingCallView] = useState(null);
      const [selectedMessage, setSelectedMessage] = useState<any>(null);
      const [showEmojiKeyboard, setShowEmojiKeyboard] = useState(false);
      const [showReactionList, setShowReactionList] = useState(false);
      const [selectedEmoji, setSelectedEmoji] = useState<string | undefined>(undefined);
      const [hideScrollToBottomButton, setHideScrollToBottomButton] = useState<boolean>(true);
      const [showDeleteModal, setShowDeleteModal] = useState(false);
      /**
       * The pending unpin/unsave awaiting confirmation, or null. Carries the message
       * with it rather than leaning on `selectedMessage`, which the options sheet
       * clears on dismiss — the dialog outlives the sheet that launched it.
       */
      const [pinSaveConfirm, setPinSaveConfirm] = useState<{
        message: CometChat.BaseMessage;
        action: "unpin" | "unsave";
      } | null>(null);

      const infoObject = useRef<CometChat.BaseMessage | null>(undefined);
      const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
      const [scrollTargetId, setScrollTargetId] = useState<string | null>(null);
      const highlightAnimatedValue = useRef(new Animated.Value(0)).current;
      const reportedMessageRef = useRef<CometChat.BaseMessage | null>(null);
      const pendingReportRef = useRef<boolean>(false);
      const bottomSheetRef = useRef<any>(null);
      const conversationId = useRef<string | null>(null);
      const streamSubscriptionRef = useRef<any>(null);
      const lastID = useRef(0);
      const reachedFirstMessage = useRef<boolean>(false);
      const agenticParentMessageIdRef = useRef<string | undefined>(undefined);
      const [hasTargetMessageId, setHasTargetMessageId] = useState(false);
      // The window shown is anchored on an older message (a jump or start-from-unread): its newest
      // row is not the chat's. Read by the offline sweep handlers, which also run from timers.
      // `aroundReachedNewestRef`: the server's page after the anchor was short, so the window does
      // end at the chat's newest message and a sweep may insert as usual.
      const aroundReachedNewestRef = useRef(false);
      // Offline ON: a jump or start-from-unread window is being filled and scrolled to its anchor.
      // Until it is positioned the list neither pages (older or newer) nor follows live messages
      // to the bottom: either would run before the anchor is on screen and leave the list at the
      // newest messages (offline paints the window in phases, so the gap is long). `positioningRef`
      // is set when the around read starts and ends when the scroll to the anchor settles, the
      // read fails or finds nothing to scroll to, or after `POSITIONING_MAX_MS`. Never set with
      // offline off, so nothing here runs, and no timer starts, there.
      const positioningRef = useRef(false);
      const positioningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
      const scrollTargetPendingRef = useRef(false);
      // A page the list asked for while it was being positioned. The list reports an edge once per
      // content length, so it would not ask again: it is read once the list is positioned.
      const deferredPagingRef = useRef({ older: false, newer: false });
      const pagingFnsRef = useRef<{ older: () => unknown; newer: () => unknown }>({ older: () => {}, newer: () => {} });
      const endPositioning = () => {
        positioningRef.current = false;
        scrollTargetPendingRef.current = false;
        if (positioningTimerRef.current) clearTimeout(positioningTimerRef.current);
        positioningTimerRef.current = null;
        const deferred = deferredPagingRef.current;
        deferredPagingRef.current = { older: false, newer: false };
        if (deferred.older) pagingFnsRef.current.older();
        if (deferred.newer) pagingFnsRef.current.newer();
      };
      const beginPositioning = () => {
        positioningRef.current = true;
        if (positioningTimerRef.current) clearTimeout(positioningTimerRef.current);
        positioningTimerRef.current = setTimeout(endPositioning, POSITIONING_MAX_MS);
      };
      useEffect(() => () => {
        if (positioningTimerRef.current) clearTimeout(positioningTimerRef.current);
      }, []);
      const anchoredWindowRef = useRef(false);
      anchoredWindowRef.current = hasTargetMessageId && !aroundReachedNewestRef.current;
      const fetchingAroundIdRef = useRef<string | null>(null); // Track which message ID we're currently fetching
      const [itemPositions, setItemPositions] = useState<Map<string, { y: number; height: number }>>(new Map());
      // Offline (ON path) bookkeeping. Untouched while offline is off.
      const offlinePathUsedRef = useRef(false); // this list ran an ON-path operation
      const listOpGenRef = useRef(0); // bumped on reset/logout and on a jump: late offline read callbacks are dropped
      const jumpGenRef = useRef(0); // bumped on a jump: a page read for the window left behind is dropped (offline on or off)
      const heldReceiptsRef = useRef(new HeldReceipts()); // receipts that beat their ack (§3.6)
      const [offlineFooter, setOfflineFooter] = useState<"none" | "connect">("none");
      // UIK-READ-03: the footer shows and the connection is back, so scrolling to the older end
      // reads again as tapping the footer does. Refs: read from scroll events and the hub's
      // connection event, not from a render.
      const offlineFooterRef = useRef<"none" | "connect">("none");
      offlineFooterRef.current = offlineFooter;
      const offlineFooterRetryableRef = useRef(false);
      // D84 (offline ON): the device was not connected and the chat has nothing saved: "Connect to load
      // messages" shows (the app's own ErrorView instead, if it passed one) and the newest page loads
      // again once, by itself, when the connection is back. Any other error is not loaded again.
      const reloadOnConnectRef = useRef(false);
      const [offlineMiss, setOfflineMiss] = useState(false);
      // The newer edge of an anchored window (after a jump) could not load offline: "Connect to load
      // more" shows there too, and on reconnect that page loads once by itself (D84 rule 9).
      const [offlineNewerBlocked, setOfflineNewerBlocked] = useState(false);
      const offlineNewerBlockedRef = useRef(false);
      offlineNewerBlockedRef.current = offlineNewerBlocked;
      // A read the kit starts by itself (cache reset, the reload after a reconnect) is quiet over rows
      // when it fails with a real error (D84 rule 5). Consumed by the next read.
      const quietNextReadRef = useRef(false);
      // Set when a window opened from search shows nothing and the list falls back to the newest
      // page: that one read sends no per-message receipts, as the search path leaves them to
      // viewability (ENG-58774).
      const searchFallbackReadRef = useRef(false);
      // Bumped on every reconnect and on unmount: a blocked-edge reload waiting for the reads in flight
      // to settle gives up when a newer one (or the unmount) replaces it.
      const edgeReloadTokenRef = useRef(0);
      const fetchNextMessagesRef = useRef<() => void>(() => {});
      // Counts the older / newer page reads started on the offline path: a blocked-edge reload that
      // finds its edge already read again since the reconnect (a tap, a scroll) leaves it to that read.
      const olderReadSeqRef = useRef(0);
      const newerReadSeqRef = useRef(0);
      useEffect(
        () => () => {
          edgeReloadTokenRef.current++;
        },
        []
      );
      const lastRetryOnScrollRef = useRef(0);
      const markUnreadMessageAsRead = (message?: CometChat.BaseMessage) => {
        const messageToMark = message || messagesContentListRef.current[0];
        if (
          messageToMark &&
          messageToMark.getSender?.()?.getUid() !== loggedInUser.current?.getUid()
        ) {
          CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, {
            message: messageToMark,
          });
          CometChat.markAsRead(messageToMark).catch((error: any) => {
            console.log("Error marking unread message as read", error);
            onError && onError(error);
          });
          setUnreadCount(0);
        }
      };
      const prevMsgListLengthRef = useRef<number>(0);
      const aMessageWasSentByMeRef = useRef<boolean>(false);
      const latestMessageRef = useRef<any | null>(null);



      useEffect(() => {
        if (messagesList.length === prevMsgListLengthRef.current + 1 && aMessageWasSentByMeRef.current) {
          aMessageWasSentByMeRef.current = false;
          setTimeout(() => {
            messageListRef.current?.scrollToOffset({ offset: 0, animated: true });
          }, 100);
        }
        prevMsgListLengthRef.current = messagesList.length;
      }, [messagesList]);


      const newMsgIndicatorPressed = useCallback(async () => {
        if (hasTargetMessageId) {
          try {
            messageRequest.current = msgRequestBuilder.current?.build() || null;
            messagesContentListRef.current = [];
            setMessagesList([]);
            setListState("loading");
            reachedFirstMessage.current = false;
            msgRequestBuilder.current?.setMessageId(0);
            messageRequest.current = msgRequestBuilder.current?.build() || null;
            await getPreviousMessages();
            // The user asked for the newest end: with start from unread that marks the whole chat
            // read, as this rebuild's empty-list read did before it became a once-per-mount opening.
            // Hidden notices newer than the newest row count too. Not after a "mark as unread".
            const newest = messagesContentListRef.current[0];
            if (
              newest &&
              startFromUnreadMessages &&
              !navigatedFromSearch &&
              !parentMessageId &&
              !hasManuallyMarkedUnreadRef.current &&
              markConversationRead(rememberIfReadOffline)
            ) {
              setUnreadCount(0);
              CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, { message: newest });
            }
            setTimeout(() => {
              scrollToBottom();
              setHideScrollToBottomButton(true);
            }, 100);
          } catch (error) {
            setListState("");
          }
        } else {
          // Merge temporary messages when unread count button is pressed
          messagesContentListRef.current = [
            ...temporaryMessageListRef.current,
            ...messagesContentListRef.current,
          ];
          temporaryMessageListRef.current = [];

          // Update latestMessageRef after merge
          if (messagesContentListRef.current.length > 0) {
            latestMessageRef.current = messagesContentListRef.current[0];
          }

          onLoad && onLoad([...messagesContentListRef.current].reverse());
          setMessagesList([...messagesContentListRef.current]);

          setTimeout(() => {
            scrollToBottom();
            setHideScrollToBottomButton(true);
            markUnreadMessageAsRead();
          }, 100);
        }
      // user/group: markConversationRead marks the chat shown now, not the one this was created for.
      }, [onLoad, hasTargetMessageId, startFromUnreadMessages, navigatedFromSearch, parentMessageId, user, group]);

      /** This chat as the SDK names a conversation: the peer's uid or the group's guid, and its type. */
      const conversationKey = (): { id: string; type: string } | null =>
        user
          ? { id: user.getUid(), type: CometChat.RECEIVER_TYPE.USER }
          : group
            ? { id: group.getGuid(), type: CometChat.RECEIVER_TYPE.GROUP }
            : null;

      /** Marks this whole chat read on the server (a bare REST call). False when there is no chat. */
      const markConversationRead = (onReadError: (e: any) => void): boolean => {
        const key = conversationKey();
        if (!key) return false;
        CometChat.markConversationAsRead(key.id, key.type).catch(onReadError);
        return true;
      };

      /**
       * Takes this mount's opening, once (`chatOpenedRef`): later reads that empty and refill the
       * list (a gap rebuild, "scroll to latest") are not an opening. Returns whether the opening may
       * mark the chat read: not after the user marked a message unread, not when opened from search.
       */
      const claimChatOpening = (): boolean => {
        if (chatOpenedRef.current) return false;
        chatOpenedRef.current = true;
        return !hasManuallyMarkedUnreadRef.current && !navigatedFromSearch;
      };

      /**
       * ENG-58774: opening the chat (its first page) marks the whole conversation read, whatever the
       * page holds. A page of only hidden messages (group-member notices with
       * hideGroupActionMessages) loads empty, yet those notices still count as unread on the
       * server; marking per shown message never cleared them. Not in a thread (it would clear the
       * whole chat), and only when `claimChatOpening` allows it. An empty page marks only a
       * conversation that exists and has unread messages (a brand-new chat has nothing to mark).
       * The per-message read marks still run after it: they are what send senders their receipts.
       * Returns whether it marked the conversation read and emitted ccMessageRead for the page.
       */
      const markChatReadOnOpen = (pageDesc: any[], onReadError: (e: any) => void): boolean => {
        if (!claimChatOpening() || parentMessageId) return false;
        const key = conversationKey();
        if (!key) return false;
        // Other components (the conversation list's badge) clear on ccMessageRead, which needs a real
        // message of this chat. An empty page has none shown: the conversation's last message is one.
        const newest = pageDesc[0];
        if (newest) {
          markConversationRead(onReadError);
          setUnreadCount(0);
          CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, { message: newest });
          return true;
        }
        const lookupGen = chatLookupGenRef.current;
        getConversationIfExists(key.id, key.type)
          .then((conversation) => {
            // The list unmounted or changed chat while the lookup ran: nothing to mark.
            if (lookupGen !== chatLookupGenRef.current) return;
            // A "mark as unread" made while the lookup ran wins.
            if (hasManuallyMarkedUnreadRef.current) return;
            if (!conversation || !(conversation.getUnreadMessageCount?.() > 0)) return;
            markConversationRead(onReadError);
            setUnreadCount(0);
            const last = conversation.getLastMessage?.();
            if (last) CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, { message: last });
          })
          // The lookup failed (not the "no conversation" answer): mark it read as if it had unread.
          .catch(() => {
            if (lookupGen !== chatLookupGenRef.current) return;
            if (hasManuallyMarkedUnreadRef.current) return;
            markConversationRead(onReadError);
            setUnreadCount(0);
          });
        return false;
      };
      const logReadError = (e: any) => console.log("Error marking conversation as read", e);

      const getPreviousMessages = async () => {
        const quietRead = quietNextReadRef.current; // a read the kit starts by itself
        quietNextReadRef.current = false;
        if (positioningRef.current) {
          deferredPagingRef.current.older = true;
          return;
        }
        if (fetchingAroundIdRef.current) return;

        if (loadingPrevMessagesRef.current) {
          return;
        }
        loadingPrevMessagesRef.current = true;
        // A jump (getMessagesAroundId) replaces the window this read was asked for: the read's
        // answer is then dropped, and the jump owns the loading flags.
        const readGen = jumpGenRef.current;
        const fromSearchFallback = searchFallbackReadRef.current; // this read is the search fallback's
        searchFallbackReadRef.current = false;
        // For agent chats with no conversation loaded, don't fetch previous messages
        if (isAgenticUser && !parentMessageId && !agenticParentMessageIdRef.current) {
          return;
        }

        // Prevent concurrent API calls
        if (loadingMessagesRef.current) {
          return;
        }

        if (reachedFirstMessage.current) {
          return;
        }
        if (messagesList.length == 0) setListState("loading");
        else {
          setLoadingMessages(true);
          loadingMessagesRef.current = true;
        }
        // Fixed: Previously passed undefined GUID to getGroup() which always failed.
        // Now we skip the scope fetch entirely when GUID is missing — the scope
        // will be populated when the group data arrives from a valid source.
        if (group != undefined && !group.getGuid()) {
          console.warn("[CometChatMessageList] Group has no GUID — skipping scope fetch.");
        } else if (group != undefined && group.getGuid() && !group.getScope()) {
          try {
            const fetchedGroup = await CometChat.getGroup(group.getGuid());
            if (fetchedGroup) {
              group.setScope(fetchedGroup.getScope?.() ?? "participant");
            }
          } catch (e: any) {
            console.warn("[CometChatMessageList] Failed to fetch group scope:", e);
            onError && onError(e);
          }
        }
        if (readGen !== jumpGenRef.current) return; // a jump began while the scope was fetched
        // Offline: gate read once for this read. ON → two-phase; OFF → today's fetch below.
        if (isOfflineOn() && messageRequest.current) {
          return getPreviousMessagesOffline(messageRequest.current, quietRead, fromSearchFallback);
        }
        failStrandedOfflineSends();
        return messageRequest.current
          ?.fetchPrevious()
          .then((msgs: any[]) => {
            if (readGen !== jumpGenRef.current) return; // older page of a window a jump replaced
            if ((messageRequest.current?.getLimit() ?? 0) > msgs.length) {
              reachedFirstMessage.current = true;
            }
            let previousMessagesFetched = [...msgs].reverse(); // Reverse for UI use

            // For agentic users with parentMessageId: the server returns the parent
            // message (via withParent) at the END of the array, out of chronological order.
            // Sort by ID to restore correct order (higher ID = newer message = first in inverted list).
            if (isAgenticUser && parentMessageId) {
              previousMessagesFetched.sort((a, b) => {
                const aId = Number(typeof a.getId === 'function' ? a.getId() : 0);
                const bId = Number(typeof b.getId === 'function' ? b.getId() : 0);
                return bId - aId;
              });
            }

            // Deduplicate within the batch for agentic users
            // (withParent can include parent as both the thread parent and a reply)
            if (isAgenticUser) {
              const seenIds = new Set<number>();
              previousMessagesFetched = previousMessagesFetched.filter((msg) => {
                const msgId = Number(typeof msg.getId === 'function' ? msg.getId() : (msg as any)?.id);
                if (!msgId || seenIds.has(msgId)) return false;
                seenIds.add(msgId);
                return true;
              });
            }

            if (messagesList.length === 0 && msgs?.length > 0) {
              CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccActiveChatChanged, {
                message: previousMessagesFetched[0],
                user: user,
                group: group,
                theme: mergedTheme,
                parentMessageId: parentMessageId,
              });
              if (conversationId.current == null)
                conversationId.current = previousMessagesFetched[0].getConversationId();
            } else if (messagesList.length === 0 && !props?.parentMessageId) {
              CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccActiveChatChanged, {
                message: previousMessagesFetched[0],
                user: user,
                group: group,
                theme: mergedTheme,
                parentMessageId: parentMessageId,
              });
            }

            // When startFromUnreadMessages is enabled, the chat starts from the first unread message
            // and shows a "New Messages" indicator above the oldest unread message.
            // This allows users to quickly see where unread messages begin.
            if (startFromUnreadMessages && previousMessagesFetched.length > 0) {
              const lastMessage = previousMessagesFetched[0];//latest message
              if (!goToMessageId && messagesList.length === 0) {
                // If we are not navigating to a specific message, we want to show the new message indicator
                // above the oldest unread message (which is the last one in the fetched list since it's reversed).
                const oldestMessage = previousMessagesFetched[previousMessagesFetched.length - 1];

                if (oldestMessage) {
                  const msgId = safeGetId(oldestMessage);
                  if (msgId !== undefined) {
                    setNewMessageIndicatorId(String(msgId));
                  }
                }
              }

              // Only mark conversation as read on initial load.
              // If we do this on every fetch (pagination), it would reset the unread count
              // even if the user manually marked a message as unread.
              // Once per mount, like markChatReadOnOpen: a later rebuild of the list is not an opening.
              // Not in a thread: the mark is conversation-wide, and a thread's open must not clear the parent chat.
              if (messagesContentListRef.current.length === 0 && claimChatOpening() && !parentMessageId) {
                // Mark entire conversation as read — clears unread count on server
                markConversationRead(logReadError);
                setUnreadCount(0);
                setNewMessageIndicatorId(null);
                //emitting event to update read receipts in other components
                CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, {
                  message: lastMessage,
                });
              }

            } else {
              // The first page: the whole conversation is marked read (ENG-58774), even an empty page.
              const openedRead =
                messagesContentListRef.current.length === 0 &&
                markChatReadOnOpen(previousMessagesFetched, logReadError);
              // A search's newest-page fallback leaves the receipts to viewability, as that search does.
              for (let index = 0; !fromSearchFallback && index < previousMessagesFetched.length; index++) {
                 const message=previousMessagesFetched[index];
                  CometChat.markAsRead(message).catch((error: any) => {
                    console.log("Error marking message as read", error);
                  })  
                if (
                  message &&
                  !message.hasOwnProperty("readAt") &&
                  loggedInUser.current?.getUid() != message?.getSender()?.getUid()
                ) {
                  CometChat.markAsRead(message).catch((error: any) => {
                    console.log("Error marking message as read", error);
                  });
                  if (index == 0 && !openedRead) // already emitted by markChatReadOnOpen
                    CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, {
                      message,
                    });
                 }
                 else break;
              }
            }
            previousMessagesFetched = previousMessagesFetched.map(
              (item: CometChat.BaseMessage, index: any) => {
                if (item.getCategory() === MessageCategoryConstants.interactive) {
                  return item;
                } else {
                  return item;
                }
              }
            );
            if (previousMessagesFetched.length > 0) {
              // Never merge a page blind. This used to be gated on `isAgenticUser`, on the
              // assumption that only a `withParent` fetch could hand back a message the list
              // already held. It is not: any re-fetch whose cursor is back at the newest
              // message returns a page this list already has, and concatenating it appends
              // every one of those messages a SECOND time — `keyExtractor` then hands React
              // two rows with the same key, and every bubble on screen, call bubbles
              // included, is drawn twice. Device-observed (5 Nov 2026): 30 rows became 60
              // and then 90. The identity used is the same `id` OR `muid` that
              // `addToMessageList` de-duplicates on, so a fetched message also replaces
              // nothing and drops nothing that the live insert path would have matched —
              // notably a hand-built `CometChat.Call`, whose only identity while the call is
              // still local is its `muid`.
              previousMessagesFetched = withoutMessagesAlreadyInList(
                previousMessagesFetched,
                messagesContentListRef.current
              );
              if (previousMessagesFetched.length > 0) {
                // These came from a FETCH, so each already carries the server's
                // threadSubscribed answer on itself — parent and replies alike (§5.7).
                // Nothing to seed: the fetched object IS the state, and replacing the held
                // object is what makes a fetched flag beat a local mirror.
                messagesContentListRef.current = [
                  ...messagesContentListRef.current,
                  ...previousMessagesFetched,
                ];
              }
              setMessagesList(messagesContentListRef.current);
            }
            if (messagesContentListRef.current.length == 0) {
              onEmpty && onEmpty();
            } else {
              onLoad && onLoad([...messagesContentListRef.current].reverse());
              setLoadingMessages(false);
              loadingMessagesRef.current = false;
            }
            setListState("");
          })
          .catch((e: any) => {
            if (readGen !== jumpGenRef.current) return;
            if (messagesContentListRef.current.length == 0) setListState("error");
            if (e?.code === "REQUEST_IN_PROGRESS") return;
            else {
              setLoadingMessages(false);
              loadingMessagesRef.current = false;
            }
            onError && onError(e);
          }).finally(() => {
            if (readGen === jumpGenRef.current) loadingPrevMessagesRef.current = false;
          });
      };

      // ── Offline (ON) path ─────────────────────────────────────────────────────────────
      // Everything below runs only when CometChat.isOfflineEnabled() said "on" for that
      // operation, or for rows the offline SDK produced (local id / offline status). With
      // offline off none of it changes a request, an event or a render (README P1).

      /** Replace the rows (newest-first) after an ON-path reconcile; applies held receipts. */
      const commitOfflineRows = (rows: any[]) => {
        messagesContentListRef.current = rows;
        setMessagesList(rows);
        // addToMessageList commits in the next animation frame; a pending/ack upsert that lands
        // before that frame would be overwritten by its stale list. Re-assert in the same queue so
        // the latest writer wins.
        batchStateUpdates(() => setMessagesList(rows));
        onLoad && onLoad([...rows].reverse());
        const held = heldReceiptsRef.current;
        if (held.size > 0) {
          for (const row of rows) {
            const id = serverIdOf(row);
            const receipt = id > 0 ? held.take(id) : undefined;
            if (receipt) updateMessageReceipt(receipt);
          }
        }
      };

      const applyOfflineResult = (result: { rows: any[]; changed: boolean }) => {
        if (result.changed) commitOfflineRows(result.rows);
      };

      /** Does `message` belong to this list (same chat, same thread level)? */
      const belongsToThisList = (message: any): boolean => {
        if (!message) return false;
        const inChat =
          checkSameConversation(message) ||
          checkMessageInSameConversation(message) ||
          messageToSameConversation(message);
        if (!inChat) return false;
        const parentId = message.getParentMessageId?.();
        if (parentMessageId) return String(parentId) === String(parentMessageId);
        return !parentId || isAgenticUser;
      };

      /** The read receipt state an ON-path row shows, or null to keep today's derivation. */
      const offlineReceiptOf = (item: any): "wait" | "error" | null => {
        const info = unsentRowInfo(item);
        if (!info) return null;
        return info.state === "failed" ? "error" : "wait";
      };

      /** Mark the open chat read while offline: the SDK clears the badge; remember it (AC-7.4). */
      const rememberIfReadOffline = (error: any) => {
        if (!isNotConnectedError(error)) return;
        const hub = OfflineHub.getInstance();
        if (user) hub.rememberReadWhileOffline(user.getUid(), CometChat.RECEIVER_TYPE.USER);
        else if (group) hub.rememberReadWhileOffline(group.getGuid(), CometChat.RECEIVER_TYPE.GROUP);
      };

      /**
       * Today's first-page side effects (active-chat event, read marks, unread indicator), run once
       * per ON-path read: with the server page, or with the cached rows when the read ended offline.
       */
      const runOfflinePageEffects = (pageDesc: any[], isInitialLoad: boolean, fromSearchFallback = false) => {
        if (isInitialLoad && (pageDesc.length > 0 || !parentMessageId)) {
          CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccActiveChatChanged, {
            message: pageDesc[0],
            user: user,
            group: group,
            theme: mergedTheme,
            parentMessageId: parentMessageId,
          });
          if (pageDesc.length > 0 && conversationId.current == null) {
            conversationId.current = pageDesc[0].getConversationId?.() ?? null;
          }
        }
        if (startFromUnreadMessages && pageDesc.length > 0) {
          if (!goToMessageId && isInitialLoad) {
            const oldestMessage = pageDesc[pageDesc.length - 1];
            const msgId = safeGetId(oldestMessage);
            if (msgId !== undefined) setNewMessageIndicatorId(String(msgId));
          }
          // Not in a thread: the mark is conversation-wide (as markChatReadOnOpen).
          if (isInitialLoad && claimChatOpening() && !parentMessageId) {
            markConversationRead(rememberIfReadOffline);
            setUnreadCount(0);
            setNewMessageIndicatorId(null);
            CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, { message: pageDesc[0] });
          }
          return;
        }
        // The first page: the whole conversation is marked read (ENG-58774), even an empty page.
        const openedRead = isInitialLoad && markChatReadOnOpen(pageDesc, rememberIfReadOffline);
        // A search's newest-page fallback leaves the receipts to viewability, as that search does.
        for (let index = 0; !fromSearchFallback && index < pageDesc.length; index++) {
          const message = pageDesc[index];
          if (!message || isOfflineUnsent(message) || message.getReadAt?.()) break;
          if (loggedInUser.current?.getUid() === message.getSender?.()?.getUid()) break;
          CometChat.markAsRead(message).catch(rememberIfReadOffline);
          if (index === 0 && !openedRead) CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, { message });
        }
      };

      /**
       * Older messages, two-phase (README §3.3): the cached page paints first, the server page
       * replaces the same slice in place. Only an empty server page ends history (BEH-READ-09b);
       * an offline read past the cache keeps what is shown and offers "Connect to load more".
       */
      const getPreviousMessagesOffline = (
        request: CometChat.MessagesRequest,
        quietRead = false,
        fromSearchFallback = false
      ) => {
        offlinePathUsedRef.current = true;
        olderReadSeqRef.current++;
        const opGen = listOpGenRef.current;
        const hubGen = OfflineHub.getInstance().gen;
        const stale = () => opGen !== listOpGenRef.current || hubGen !== OfflineHub.getInstance().gen;
        const isInitialLoad = messagesContentListRef.current.length === 0;
        let cachedKeys = new Set<string>();
        let paintedKeys: string[] = [];
        let cachedDesc: any[] = [];
        let effectsRun = false;
        const finishLoad = () => {
          if (messagesContentListRef.current.length === 0) {
            onEmpty && onEmpty();
          } else {
            onLoad && onLoad([...messagesContentListRef.current].reverse());
          }
          setLoadingMessages(false);
          loadingMessagesRef.current = false;
          setListState("");
        };
        return fetchTwoPhase<any>(
          request,
          "previous",
          {
            onCached: (page) => {
              cachedDesc = [...page].reverse();
              cachedKeys = cachedKeysOf(page);
              const listed = cachedKeysOf(messagesContentListRef.current);
              paintedKeys = [...cachedKeys].filter((key) => !listed.has(key));
              applyOfflineResult(upsertSortedDesc(messagesContentListRef.current, page));
              // Cached rows are the first paint: no loader over them.
              if (messagesContentListRef.current.length > 0) setListState("");
            },
            onServer: (page) => {
              applyOfflineResult(
                dropUnjoinedCachedPageDesc(
                  reconcileServerPageDesc(messagesContentListRef.current, cachedKeys, page),
                  paintedKeys,
                  [...cachedKeys],
                  page,
                  "previous"
                )
              );
              if (page.length === 0) reachedFirstMessage.current = true;
              reloadOnConnectRef.current = false;
              setOfflineMiss(false);
              setOfflineFooter("none");
              offlineFooterRetryableRef.current = false;
              if (!effectsRun) {
                effectsRun = true;
                runOfflinePageEffects([...page].reverse(), isInitialLoad, fromSearchFallback);
              }
              finishLoad();
            },
            onError: (error, failedOffline) => {
              // Not connected: the SDK said so, or it reports no connection.
              const notConnected = failedOffline || sdkConnected() === false;
              if (notConnected) {
                if (messagesContentListRef.current.length === 0) {
                  // D84 rule 3: nothing on screen and not connected: "Connect to load messages" (the
                  // app's own ErrorView instead if it passed one), not an empty chat; onError once.
                  // It loads again once on reconnect.
                  reloadOnConnectRef.current = true;
                  setOfflineMiss(true);
                  setOfflineFooter("none");
                  offlineFooterRetryableRef.current = false;
                  setListState("error");
                  setLoadingMessages(false);
                  loadingMessagesRef.current = false;
                  onError && onError(error as CometChat.CometChatException);
                  return;
                }
                // Saved messages stay (BEH-READ-05) with "Connect to load more" at that edge. D84 rule 2:
                // not connected over rows is not an error, so nothing is reported. A read that gave up
                // after the connection was already back is retryable by scrolling at once.
                setOfflineFooter("connect");
                offlineFooterRetryableRef.current = sdkConnected() === true;
                if (!effectsRun && isInitialLoad && cachedDesc.length > 0) {
                  effectsRun = true;
                  runOfflinePageEffects(cachedDesc, isInitialLoad, fromSearchFallback);
                }
                finishLoad();
                return;
              }
              reloadOnConnectRef.current = false;
              setOfflineMiss(false);
              // Never blank cached rows already shown (BEH-READ-06).
              const nothingShown = messagesContentListRef.current.length == 0;
              if (nothingShown) setListState("error");
              setLoadingMessages(false);
              loadingMessagesRef.current = false;
              // D84 rule 4 and 5: a real error is reported once; over rows only when the user or app
              // started the read (open, paging), not one the kit started by itself.
              if (nothingShown || !quietRead) onError && onError(error as CometChat.CometChatException);
            },
          },
          stale
        ).finally(() => {
          loadingPrevMessagesRef.current = false;
        });
      };

      /** "Connect to load more" tapped (or scrolled to, once online): try the older page again. */
      const retryOfflineOlderPage = () => {
        setOfflineFooter("none");
        offlineFooterRetryableRef.current = false;
        loadingPrevMessagesRef.current = false;
        getPreviousMessages();
      };

      /** "Connect to load more" tapped at the newer edge of an anchored window: try that page again. */
      const retryOfflineNewerPage = () => {
        setOfflineNewerBlocked(false);
        offlineNewerBlockedRef.current = false;
        fetchNextMessagesRef.current();
      };

      /**
       * Reconnect (D84 rule 9): the page that failed offline at each blocked "Connect to load more" edge
       * loads once, by itself. It waits for the reads in flight to settle, loads the older edge, waits for
       * that to settle, then the newer edge. An edge loads only if it is still blocked when its turn comes
       * (a tap, or a read that answered meanwhile, already took care of it), and nothing loads once the
       * window changed (a jump, a logout, another chat) or the list is being positioned past its limit.
       * With nothing shown the empty list reads the newest page instead (the error state's reload).
       */
      const loadBlockedEdgesOnReconnect = () => {
        if (!isOfflineOn() || messagesContentListRef.current.length === 0) return;
        if (offlineFooterRef.current !== "connect" && !offlineNewerBlockedRef.current) return;
        const token = ++edgeReloadTokenRef.current;
        const olderSeq = olderReadSeqRef.current;
        const newerSeq = newerReadSeqRef.current;
        const opGen = listOpGenRef.current;
        const jumpGen = jumpGenRef.current;
        const sameWindow = () =>
          token === edgeReloadTokenRef.current && opGen === listOpGenRef.current && jumpGen === jumpGenRef.current;
        const idle = () =>
          !loadingPrevMessagesRef.current &&
          !loadingMessagesRef.current &&
          !fetchingAroundIdRef.current &&
          !positioningRef.current;
        /** Resolves true once no read is in flight and the window is still this one. */
        const settled = async (): Promise<boolean> => {
          for (let waited = 0; waited <= EDGE_RELOAD_MAX_WAIT_MS; waited += EDGE_RELOAD_POLL_MS) {
            if (!sameWindow()) return false;
            if (idle()) return true;
            await new Promise<void>((resolve) => setTimeout(() => resolve(), EDGE_RELOAD_POLL_MS));
          }
          return false;
        };
        void (async () => {
          if (!(await settled())) return;
          if (offlineFooterRef.current === "connect" && olderReadSeqRef.current === olderSeq) {
            retryOfflineOlderPage();
            // A read that starts but never finishes (a hung request) must not hold the newer edge forever.
            await new Promise<void>((resolve) => setTimeout(() => resolve(), 0));
            if (!(await settled())) return;
          }
          if (offlineNewerBlockedRef.current && newerReadSeqRef.current === newerSeq) retryOfflineNewerPage();
        })();
      };

      /**
       * UIK-READ-03: once the connection is back, a scroll gesture at the older end reads the page
       * the footer stands for, as a tap on it does. The list's own end-reached event does not fire
       * again while the user stays at that end, so the scroll events themselves are the trigger.
       * Nothing is read on reconnect by itself (UIK-SYNC-01). Inert unless the footer shows and the
       * connection is back, so with offline off it never runs.
       */
      const retryOlderOnScroll = () => {
        if (!offlineFooterRetryableRef.current || offlineFooterRef.current !== "connect") return;
        if (loadingPrevMessagesRef.current || loadingMessagesRef.current || fetchingAroundIdRef.current) return;
        const { layoutHeight, contentHeight } = currentScrollPosition.current;
        const y = currentScrollPosition.current.y ?? 0;
        // Inverted list: the older end is where the offset plus the viewport reaches the content's end.
        if (!layoutHeight || contentHeight - (y + layoutHeight) > layoutHeight * 0.5) return;
        const now = Date.now();
        if (now - lastRetryOnScrollRef.current < RETRY_ON_SCROLL_GAP_MS) return;
        lastRetryOnScrollRef.current = now;
        retryOfflineOlderPage();
      };

      /**
       * After a PARTIAL or failed sweep: one fresh two-phase read of the newest window (README
       * §3.7). If the server page does not overlap what is shown, more was missed than one page,
       * so the list resets to that window (own unsent rows stay); older pages reload on scroll.
       */
      const refreshNewestWindow = () => {
        if (!msgRequestBuilder.current) return;
        offlinePathUsedRef.current = true;
        const builder: any = cloneRequestBuilder(msgRequestBuilder.current as any);
        builder?.setMessageId?.(0);
        const request = builder?.build?.();
        if (!request) return;
        const shownIds = new Set(messagesContentListRef.current.map(serverIdOf).filter((id) => id > 0));
        const opGen = listOpGenRef.current;
        const hubGen = OfflineHub.getInstance().gen;
        const stale = () => opGen !== listOpGenRef.current || hubGen !== OfflineHub.getInstance().gen;
        let cachedKeys = new Set<string>();
        void fetchTwoPhase<any>(
          request,
          "previous",
          {
            onCached: (page) => {
              cachedKeys = cachedKeysOf(page);
            },
            onServer: (page) => {
              const overlaps = page.length === 0 || shownIds.size === 0 || page.some((m) => shownIds.has(serverIdOf(m)));
              if (overlaps) {
                applyOfflineResult(reconcileServerPageDesc(messagesContentListRef.current, cachedKeys, page));
                return;
              }
              const unsent = messagesContentListRef.current.filter((m) => serverIdOf(m) === 0 && !m?.isStreamMessage);
              const reset = upsertSortedDesc([...page].reverse(), unsent).rows;
              messageRequest.current = request;
              reachedFirstMessage.current = false;
              temporaryMessageListRef.current = [];
              commitOfflineRows(reset);
            },
            onError: () => {
              /* the next sweep heals; never blank the list */
            },
          },
          stale
        );
      };

      /**
       * Kill switch (UIK-LIFE-03): offline turned off while un-acked rows are shown. They turn
       * failed (direct), with Retry as a fresh send, and one notice. Only lists that used the
       * offline path can hold such rows.
       */
      const failStrandedOfflineSends = () => {
        if (!offlinePathUsedRef.current) return;
        const hub = OfflineHub.getInstance();
        const stranded = [...messagesContentListRef.current, ...temporaryMessageListRef.current].filter(
          (m) => {
            const info = unsentRowInfo(m, hub);
            return !!info && !info.direct && info.state !== "failed";
          }
        );
        if (stranded.length === 0) return;
        for (const message of stranded) hub.reportFailure(message, "", { direct: true });
        hub.notify({ kind: "messages_not_sent", count: stranded.length, conversationId: conversationId.current ?? undefined });
      };

      /**
       * Whether a swept row would show: its type and category pass the filter the list loads with.
       * Keeps the server's `action`/`message` record of an edit or delete (BEH-SYNC-25/31) out of the
       * list; the edited or deleted original (a normal message) still updates in place.
       */
      const sweptRowAccepted = (m: any): boolean => isAcceptedByFilter(sweepFilterRef.current, m);

      /** A message the SDK's sweep delivered (`source === "SYNC"`): sorted insert, no sound/+1/receipt. */
      const insertSyncedMessage = (message: any) => {
        if (!belongsToThisList(message) || !sweptRowAccepted(message)) return;
        offlinePathUsedRef.current = true;
        // Anchored on an older message: take the copy of a row shown, never insert past the end.
        const rows = messagesContentListRef.current;
        const incoming = anchoredWindowRef.current ? onlyShownRows(rows, [message]) : [message];
        if (incoming.length > 0) applyOfflineResult(upsertSortedDesc(rows, incoming));
      };

      /**
       * A sweep that ran its conversation phase only (a cold start: no message phase until the SDK
       * has a sync watermark, BEH-SYNC-11/32) brings this chat's newer last message on the
       * conversation, not on any message callback. When no message phase follows for this chat
       * and that message is not shown, refresh the newest window once (the same single read a
       * PARTIAL sweep gets) so the open chat does not miss it.
       */
      const coldSweepCheckRef = useRef<ReturnType<typeof setTimeout> | null>(null);
      const onConversationSynced = (event: ConversationSyncEvent) => {
        const hub = OfflineHub.getInstance();
        if (event.gen !== hub.gen || !offlinePathUsedRef.current) return;
        // Anchored on an older message: the newest window is not what is shown; "load newer" reads it.
        if (anchoredWindowRef.current) return;
        const mine = event.conversations.find((c: any) => {
          const last = c?.getLastMessage?.();
          return !!last && belongsToThisList(last) && !last.getParentMessageId?.();
        });
        const last = mine?.getLastMessage?.();
        const lastId = serverIdOf(last);
        if (!lastId || lastId <= newestServerId(messagesContentListRef.current)) return;
        if (coldSweepCheckRef.current) clearTimeout(coldSweepCheckRef.current);
        const gen = hub.gen;
        coldSweepCheckRef.current = setTimeout(() => {
          coldSweepCheckRef.current = null;
          if (gen !== OfflineHub.getInstance().gen || anchoredWindowRef.current) return;
          if (messagesContentListRef.current.some((m) => serverIdOf(m) === lastId)) return;
          refreshNewestWindow();
        }, COLD_SWEEP_SETTLE_MS);
      };

      /** Read the newest page again, two-phase, from a fresh request (cache reset; reconnect over an error view). */
      const reloadNewestPage = () => {
        reachedFirstMessage.current = false;
        loadingPrevMessagesRef.current = false;
        loadingMessagesRef.current = false;
        if (msgRequestBuilder.current) {
          const builder: any = cloneRequestBuilder(msgRequestBuilder.current as any);
          builder?.setMessageId?.(0);
          messageRequest.current = builder?.build?.() ?? messageRequest.current;
        }
        setListState("loading");
        quietNextReadRef.current = true; // the kit starts this read: a real error over rows stays quiet
        getPreviousMessages();
      };

      const offlineHandlers = {
        onConversationSync: onConversationSynced,
        onSendState: (event: SendStateEvent) => {
          const hub = OfflineHub.getInstance();
          if (event.gen !== hub.gen || !belongsToThisList(event.message)) return;
          offlinePathUsedRef.current = true;
          if (event.state === "discarded") {
            temporaryMessageListRef.current = temporaryMessageListRef.current.filter(
              (m) => findRowIndex([m], event.message) === -1
            );
            applyOfflineResult(removeRowDesc(messagesContentListRef.current, event.message));
            return;
          }
          // A fresh reference, so the memoized bubble re-renders with the new state.
          applyOfflineResult(upsertSortedDesc(messagesContentListRef.current, [CommonUtils.clone(event.message)]));
        },
        onMessageSync: (event: MessageSyncEvent) => {
          const hub = OfflineHub.getInstance();
          if (event.gen !== hub.gen) return;
          // A message phase ran: it delivers the chat's new messages itself (no cold refresh).
          if (coldSweepCheckRef.current) {
            clearTimeout(coldSweepCheckRef.current);
            coldSweepCheckRef.current = null;
          }
          const anchored = anchoredWindowRef.current;
          const forThisChat = event.messages.filter(
            (m: any) =>
              belongsToThisList(m) &&
              !(hideGroupActionMessages && m?.getCategory?.() === MessageCategoryConstants.action) &&
              sweptRowAccepted(m)
          );
          // Anchored on an older message (a jump, start-from-unread): the sweep updates the rows
          // shown and inserts nothing. A newer message put past the window's end leaves a hole, and
          // "load newer" anchors on the newest row shown, so it would skip everything in it. The
          // messages are in the SDK's store: scrolling to the end, or "latest", reads them.
          const forThisList = anchored ? onlyShownRows(messagesContentListRef.current, forThisChat) : forThisChat;
          heldReceiptsRef.current.clear();
          if (forThisList.length > 0) {
            offlinePathUsedRef.current = true;
            applyOfflineResult(upsertSortedDesc(messagesContentListRef.current, forThisList));
          }
          // One cumulative read receipt for the newest message, if the user is at the bottom.
          const newest = messagesContentListRef.current.find((m) => serverIdOf(m) > 0 && !m?.isStreamMessage);
          if (
            !anchored &&
            forThisList.length > 0 &&
            newest &&
            (isAtBottom() || isNearBottom()) &&
            !newest.getReadAt?.() &&
            newest.getSender?.()?.getUid?.() !== loggedInUser.current?.getUid()
          ) {
            CometChat.markAsRead(newest).catch(rememberIfReadOffline);
            CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, { message: newest });
          }
          if (event.outcome === "PARTIAL" && offlinePathUsedRef.current && !anchored) refreshNewestWindow();
        },
        onSyncFailed: (event: SyncFailedEvent) => {
          if (event.phase !== "message" || event.gen !== OfflineHub.getInstance().gen) return;
          if (offlinePathUsedRef.current && !anchoredWindowRef.current) refreshNewestWindow();
        },
        onMessagesUpdated: (event: MessagesUpdatedEvent) => {
          if (event.gen !== OfflineHub.getInstance().gen) return;
          const rows = messagesContentListRef.current;
          // Update rows shown; never insert (BEH-INV-11).
          const shown = event.messages.filter((m: any) => findRowIndex(rows, m) !== -1);
          if (shown.length > 0) applyOfflineResult(upsertSortedDesc(rows, shown));
        },
        onSessionEnded: () => {
          // Logout, user switch or cache reset: nothing of the old session stays on screen.
          if (!offlinePathUsedRef.current) return;
          listOpGenRef.current++;
          heldReceiptsRef.current.clear();
          temporaryMessageListRef.current = [];
          messagesContentListRef.current = [];
          setMessagesList([]);
          setOfflineFooter("none");
          setOfflineNewerBlocked(false);
          setOfflineMiss(false);
          offlineFooterRetryableRef.current = false;
          reloadOnConnectRef.current = false;
        },
        onConnected: () => {
          // The connection is back (offline ON): a shown footer now loads on scroll as well as on
          // tap (UIK-READ-03). Nothing is fetched on reconnect except the one load again of the offline
          // state (D84 rule 8) and the page behind each blocked "Connect to load more" edge (rule 9).
          if (isOfflineOn() && offlineFooterRef.current === "connect") offlineFooterRetryableRef.current = true;
          if (reloadOnConnectRef.current && isOfflineOn()) {
            reloadOnConnectRef.current = false;
            reloadNewestPage();
            return;
          }
          loadBlockedEdgesOnReconnect();
        },
        onCacheReset: (event: CacheResetEvent) => {
          if (event.gen !== OfflineHub.getInstance().gen) return;
          if (!offlinePathUsedRef.current && !isOfflineOn()) return;
          // Reload two-phase from the rebuilt cache.
          reloadNewestPage();
        },
      };
      const offlineHandlersRef = useRef(offlineHandlers);
      offlineHandlersRef.current = offlineHandlers;

      useEffect(() => {
        // Private hub channel (never the public bus). Inert while offline is off: nothing emits.
        const hub = OfflineHub.getInstance();
        const subscriptions = [
          hub.sendState$.subscribe((e) => offlineHandlersRef.current.onSendState(e)),
          hub.messageSync$.subscribe((e) => offlineHandlersRef.current.onMessageSync(e)),
          hub.conversationSync$.subscribe((e) => offlineHandlersRef.current.onConversationSync(e)),
          hub.syncFailed$.subscribe((e) => offlineHandlersRef.current.onSyncFailed(e)),
          hub.messagesUpdated$.subscribe((e) => offlineHandlersRef.current.onMessagesUpdated(e)),
          hub.session$.subscribe(() => offlineHandlersRef.current.onSessionEnded()),
          hub.cacheReset$.subscribe((e) => offlineHandlersRef.current.onCacheReset(e)),
          hub.connected$.subscribe(() => offlineHandlersRef.current.onConnected()),
        ];
        return () => {
          subscriptions.forEach((s) => s.unsubscribe());
          if (coldSweepCheckRef.current) clearTimeout(coldSweepCheckRef.current);
        };
      }, []);

      const { notice: offlineNotice, dismiss: dismissOfflineNotice } = useOfflineNotice(
        !hideOfflineNotices,
        (n) => !n.previewsOnly && (!n.conversationId || !conversationId.current || n.conversationId === conversationId.current)
      );

      /** Retry on a failed row: the SDK's retry for an outbox row, a fresh send otherwise. */
      const onRetryPress = (item: any) => {
        const hub = OfflineHub.getInstance();
        const offlineRow = isOfflineUnsent(item) || hub.directFailureOf(item) !== undefined;
        if (offlineRow && isOfflineOn()) {
          retryFailedMessage(item, sendKindOf(item));
          return;
        }
        if (offlineRow) hub.clearDirectFailed(item);
        resendMediaMessage(item);
      };

      /**
       * Delete on an unsent row (BEH-SEND-36, R162): `discardLocalMessage` for an outbox row, the
       * screen only for a direct failure. A refusal never leaves a ghost row or a half change.
       */
      const onDeleteUnsentPress = (item: any) => {
        void deleteUnsentMessage(item).then((outcome) => {
          switch (outcome.kind) {
            case "removed":
              return; // the hub's discarded event removed the row
            case "sent": {
              // It went out meanwhile: delete it on the server, today's path and events.
              const sent = messagesContentListRef.current.find((m) => serverIdOf(m) === outcome.serverId);
              if (sent) deleteMessage(sent);
              else
                CometChat.deleteMessage(String(outcome.serverId))
                  .then((res: any) => CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageDeleted, { message: res }))
                  .catch((e: any) => onError && onError(e));
              return;
            }
            case "disabled":
              // Kill switch: every stranded row turns failed (direct); this one is then removed
              // from the screen, which is what Delete does for a direct failure.
              failStrandedOfflineSends();
              OfflineHub.getInstance().reportDiscardedByUser(item);
              return;
            case "in_flight":
              // Its send is under way: the row stays and the "Sending… try again in a moment"
              // notice is up (raised by the SDK's answer, R162). Not an error.
              return;
            default:
              // Not connected, store blip: the row stays; today's error.
              onError && onError((outcome as any).error);
              showToast(t("SOMETHING_WRONG"));
          }
        });
      };

      /**
       * The options of an own unsent row (R162 / S73): Retry and Delete on every PENDING, SENDING
       * and FAILED row, and nothing that needs a server id. The SDK decides whether it can act: a
       * row whose send is under way answers IN_FLIGHT and the "Sending…" notice shows.
       */
      const openUnsentMessageOptions = (item: any) => {
        const actions = unsentActionsOf(unsentRowInfo(item));
        if (actions.length === 0) return;
        const dataSource: any = ChatConfigurator.dataSource;
        const options: any[] = [];
        if (actions.includes("retry")) {
          options.push({
            id: OFFLINE_OPTION_IDS.retry,
            title: t("RETRY"),
            icon: <Icon name="retry" color={mergedTheme.color.iconSecondary} />,
            onPress: () => {
              onRetryPress(item);
              requestAnimationFrame(() => setShowMessageOptions([]));
            },
          });
        }
        if (actions.includes("delete")) {
          const del = dataSource?.getDeleteOption?.(mergedTheme) ?? { id: MessageOptionConstants.deleteMessage, title: t("DELETE") };
          options.push({
            ...del,
            id: OFFLINE_OPTION_IDS.delete,
            onPress: () => {
              requestAnimationFrame(() => setShowMessageOptions([]));
              onDeleteUnsentPress(item);
            },
          });
        }
        setSelectedMessage(item);
        setShowMessageOptions(options);
      };

      const highlightMessage = (messageId: string) => {
        setHighlightedMessageId(messageId);
        highlightAnimatedValue.setValue(0);
        Animated.sequence([
          Animated.timing(highlightAnimatedValue, {
            toValue: 1,
            duration: 300,
            useNativeDriver: false,
          }),
          Animated.delay(2000), // Hold highlighted state for 2 seconds
          Animated.timing(highlightAnimatedValue, {
            toValue: 0,
            duration: 500,
            useNativeDriver: false,
          }),
        ]).start(() => {
          setHighlightedMessageId(null);
        });
      };

      const getMessagesAroundId = async (messageId: string) => {
        if (fetchingAroundIdRef.current === messageId) {
          return;
        }

        if (isAgenticUser && !parentMessageId && !agenticParentMessageIdRef.current) {
          return;
        }

        fetchingAroundIdRef.current = messageId; // Mark this message as being fetched
        // The jump replaces the window: a page read already in flight (older or newer) belongs to
        // the window being left and must not land in the jumped-to one. Its callbacks are dropped
        // (generation), so its loading flags are released here instead.
        const thisJumpGen = ++jumpGenRef.current; // a later jump bumps it: this one no longer owns the list
        listOpGenRef.current++;
        loadingPrevMessagesRef.current = false;
        loadingMessagesRef.current = false;
        setLoadingMessages(false);
        setBottomLoading(false);
        setOfflineNewerBlocked(false); // the window being left owned that edge
        aroundReachedNewestRef.current = false;
        const aroundIdOffline = isOfflineOn(); // gate read once for this jump
        let openNewestInstead = false; // set when the window would show nothing (ENG-58774)
        // What this jump's paints pointed the list at: a later paint (the server's, offline) that
        // drops that row retargets it to the new first shown successor.
        let paintedScrollId: string | null = null;
        let paintedMarkerId: string | null = null;
        // Offline ON only (UIK-GATE-02/03): its phased paint is what leaves the list unpositioned
        // while paging and live messages run. With offline off the around read is today's, untouched.
        if (aroundIdOffline) beginPositioning();

        // Check if message exists in current list
        const messageExists = messagesContentListRef.current.find(msg =>
          String(msg.getId()) === String(messageId)
        );

        if (messageExists) {
          setHasTargetMessageId(true);
        } else {
          // Message is far, show navigation loading
          setNavigationLoading(true);
          setHasTargetMessageId(true);
        }

        try {
          const targetMessageId = Number(messageId);
          msgRequestBuilder.current?.setMessageId(targetMessageId);
          messageRequest.current = msgRequestBuilder.current?.build() || null;

          // Create request builder for next messages (messages after the target).
          // Same types/categories filter as the main list: without it the server also returns
          // the hidden edit/delete records (category "action", type "message"), which no
          // template renders, so each one became an empty padded row after the jump. ENG-58774:
          // the list's own filter, so hidden group-member notices stay out too.
          const buildNextMessagesRequest = () => {
            let nextMessagesRequest = applyFilterToRequest(
              new CometChat.MessagesRequestBuilder()
                .setLimit(AROUND_NEXT_PAGE_LIMIT)
                .setMessageId(targetMessageId),
              readFilter()
            );

            if (user) {
              nextMessagesRequest = nextMessagesRequest.setUID(user.getUid());
            }

            if (group) {
              nextMessagesRequest = nextMessagesRequest.setGUID(group.getGuid());
            }

            // Main chat: Server excludes thread replies
            if (!parentMessageId) {
              nextMessagesRequest = nextMessagesRequest.hideReplies(true);
            }
            // Thread: Server includes only relevant messages
            else {
              nextMessagesRequest = nextMessagesRequest
                .setParentMessageId(Number(parentMessageId))
                .hideReplies(false);
              if (isAgenticUser) {
                nextMessagesRequest = nextMessagesRequest.withParent(true);
              }
            }
            return nextMessagesRequest;
          };

          // Show the anchored window (target + the page after it). `firstPaint` is false only for
          // the offline path's server repaint over its cached paint: the one-time work (search
          // unread lookup, scroll target) is not repeated. `final` is false on the offline
          // path, which decides after both reads ended which paint was the last.
          const presentAroundPage = (
            targetMessage: any,
            rawNextMessages: any[],
            firstPaint: boolean,
            final = true
          ) => {
            // ENG-58774: only what the list would load. The target (the last message read, for
            // start-from-unread) can be one the filter hides, such as a group-member notice.
            const filter = sweepFilterRef.current;
            const shownTarget = isAcceptedByFilter(filter, targetMessage) ? targetMessage : null;
            const nextMessages = rawNextMessages.filter((m) => isAcceptedByFilter(filter, m));
            if (!shownTarget && nextMessages.length === 0) {
              // Nothing of this window would show: open on the newest page instead, at the bottom,
              // with no "New messages" line (once the jump has let go of the list, below).
              if (final) openNewestInstead = true;
              return false;
            }
            // Combine messages: previous (reversed) + target + next
            const allMessages = [
              // ...previousMessages,
              ...(shownTarget ? [shownTarget] : []),
              ...nextMessages
            ].reverse();
            // The row to scroll to: the target when it shows, else the first message after it.
            const scrollId: string = shownTarget ? messageId : String(nextMessages[0].getId());

            // Remove duplicates and sort by timestamp (newest at top for FlatList)
            const uniqueMessages = allMessages
            // .filter((message, index, array) => 
            //   array.findIndex(m => m.getId() === message.getId()) === index
            // )
            // .sort((a, b) => b.getSentAt() - a.getSentAt());

            if (uniqueMessages.length > 0) {
              // Check if this is the initial load using ref to ensure fresh state
              const isInitialLoad = messagesContentListRef.current.length === 0;
              chatOpenedRef.current = true; // the anchored window is this mount's opening
              messagesContentListRef.current = uniqueMessages;
              setMessagesList(uniqueMessages);
              onLoad && onLoad([...uniqueMessages].reverse());

              //This check is used to determine if this is the Initial Load of the chat screen.
              // Check if this is the initial load (messagesList is empty).
              // We check messagesList.length === 0 because setMessagesList above is async,
              // so messagesList still reflects the state before this update.
              // We only want to mark as read on the first load, not during subsequent updates.
              // The !navigatedFromSearch condition ensures we don't mark as read when navigating from search results,
              // as the user might want to keep messages unread for reference.
              if (startFromUnreadMessages && isInitialLoad && !navigatedFromSearch && !goToMessageId) {
                shouldSuppressHighlightRef.current = true;
                // Mark entire conversation as read — clears unread count on server
                markConversationRead(logReadError);
                setUnreadCount(0);
                // ENG-58774: the "New messages" line goes on the first unread message shown. With none
                // shown (every unread one is hidden) there is no line, not one on the last message read.
                // The list still opens on the last message read when it shows; only a hidden one
                // moves the scroll to the first message shown after it (set above).
                paintedMarkerId = nextMessages.length > 0 ? String(nextMessages[0].getId()) : null;
                setNewMessageIndicatorId(paintedMarkerId);
                //emitting event to update read receipts in other components
                CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, {
                  message: uniqueMessages[0],
                });
              } else if (navigatedFromSearch && firstPaint) {
                // If we navigated from search, we want to show the "New Messages" indicator
                // but NOT mark the conversation as read immediately.
                // We fetch the first unread message to place the indicator correctly.
                const fetchFirstUnread = async () => {
                  try {
                    const key = conversationKey();
                    if (!key) return;

                    const conversation = await getConversationIfExists(key.id, key.type);
                    if (!conversation) return;
                    const unreadCount = conversation.getUnreadMessageCount();
                    setUnreadCount(unreadCount);

                    if (unreadCount > 0) {
                      const lastReadMsgId = conversation.getLastReadMessageId();

                      if (lastReadMsgId) {
                        // Filtered like the main list, so the "New messages" marker lands on the
                        // first unread message that is actually shown, not on a hidden edit/delete record.
                        let request = applyFilterToRequest(
                          new CometChat.MessagesRequestBuilder()
                            .setLimit(1)
                            .setMessageId(Number(lastReadMsgId)),
                          readFilter()
                        );

                        if (user) request = request.setUID(user.getUid());
                        if (group) request = request.setGUID(group.getGuid());

                        if (!parentMessageId) {
                          request = request.hideReplies(true);
                        } else {
                          request = request.setParentMessageId(Number(parentMessageId)).hideReplies(false);
                          if (isAgenticUser) {
                            request = request.withParent(true);
                          }
                        }

                        const unreadMessages = await request.build().fetchNext();
                        if (unreadMessages.length > 0) {
                          setNewMessageIndicatorId(String(unreadMessages[0].getId()));
                        }
                      }
                    }
                  } catch (e) {
                    console.log("Error fetching first unread message", e);
                  }
                };
                fetchFirstUnread();
              }

              // Reset layout state and set up for scrolling to target message
              // console.log(`Setting scroll target to message: ${messageId}`);
              if (firstPaint) {
                scrollTargetPendingRef.current = true;
                // A hidden target: the list opens on the next message shown, which is not the one
                // asked for, so it is not highlighted as if it were.
                if (!shownTarget) shouldSuppressHighlightRef.current = true;
                paintedScrollId = scrollId;
                setScrollTargetId(scrollId);
              } else {
                // A repaint (the server's after the cached rows): the rows it replaced may have held
                // the row the scroll or the "New messages" line was aimed at (a hidden target's first
                // shown successor). Aim both at what is shown now, or the scroll would chase a vanished row.
                const shownIds = new Set(uniqueMessages.map((m) => String(m.getId())));
                if (paintedScrollId !== null && scrollTargetPendingRef.current && !shownIds.has(paintedScrollId)) {
                  paintedScrollId = scrollId;
                  setScrollTargetId(scrollId);
                }
                if (paintedMarkerId !== null && !shownIds.has(paintedMarkerId)) {
                  paintedMarkerId = nextMessages.length > 0 ? String(nextMessages[0].getId()) : null;
                  setNewMessageIndicatorId(paintedMarkerId);
                }
              }
            }
            return true;
          };

          if (aroundIdOffline) {
            // Offline ON (BEH-READ-29): the target and the page after it, both two-phase. The
            // cached pair paints first; the server pair replaces it; offline a cached pair stays.
            const opGen = listOpGenRef.current;
            const hubGen = OfflineHub.getInstance().gen;
            let painted = false;
            let lastPaintShown = true; // whether the last paint (cached or server) showed any row
            let failure: { error: unknown; notConnected: boolean } | null = null;
            offlinePathUsedRef.current = true;
            await readAroundTwoPhase<any>(
              (listener) => offlineSdk().getMessageDetails(targetMessageId, listener),
              buildNextMessagesRequest().build(),
              {
                onPaint: (targetMessage, nextMessages, phase) => {
                  // A short page from the server is the chat's newest end; a cached one proves nothing.
                  aroundReachedNewestRef.current = phase === "server" && nextMessages.length < AROUND_NEXT_PAGE_LIMIT;
                  // A cached paint that shows nothing leaves the first-paint work to the server paint.
                  lastPaintShown = presentAroundPage(targetMessage, nextMessages, !painted, false);
                  if (lastPaintShown) painted = true;
                },
                onError: (error, notConnected) => {
                  failure = { error, notConnected };
                },
                // The saved window stays on screen. D84 rule 2 and 5: a jump that could not reach the server
                // reports nothing; a real error reports once (the user started the jump).
                onKeptRowsError: (error) => {
                  if (isNotConnectedError(error) || sdkConnected() === false) return;
                  onError && onError(error as CometChat.CometChatException);
                },
              },
              () => opGen !== listOpGenRef.current || hubGen !== OfflineHub.getInstance().gen
            );
            if (failure) throw (failure as { error: unknown }).error ?? new Error("message not found");
            // Whichever paint was the last (the server's, or a cached one kept when the server read
            // failed) showed nothing: open on the newest page instead, unless the read went stale.
            const stale = opGen !== listOpGenRef.current || hubGen !== OfflineHub.getInstance().gen;
            if (!lastPaintShown && !stale) openNewestInstead = true;
            setListState("");
            return;
          }

          // Get the target message first to ensure it exists
          const targetMessage = await CometChat.getMessageDetails(targetMessageId);
          if (!targetMessage) {
            setListState("");
            return;
          }

          let nextMessagesRequest = buildNextMessagesRequest();

          // Fetch messages before and after the target message
          const nextMessages = await nextMessagesRequest.build().fetchNext();

          presentAroundPage(targetMessage, nextMessages, true);

          setListState("");
        } catch (error) {
          console.log("Error fetching messages around ID:", error);
          if (aroundIdOffline && isNotConnectedError(error)) {
            // Offline: the anchored read needs the server; open on the saved newest window instead.
            endPositioning();
            setNavigationLoading(false);
            setHasTargetMessageId(false);
            fetchingAroundIdRef.current = null;
            msgRequestBuilder.current?.setMessageId(0);
            messageRequest.current = msgRequestBuilder.current?.build() || null;
            // D84 rule 2: rows on screen stay and a jump that could not reach the server reports nothing.
            // With nothing on screen the newest-page read below shows "Connect to load messages" and reports.
            getPreviousMessages();
            return;
          }
          endPositioning();
          // D83 (offline ON): rows on screen stay, no error view over them.
          if (aroundIdOffline && messagesContentListRef.current.length > 0) setListState("");
          else setListState("error");
          setNavigationLoading(false);
          onError && onError(error as CometChat.CometChatException);
        } finally {
          // setNavigationLoading(false);
          fetchingAroundIdRef.current = null;
          // Nothing was painted to scroll to (an empty answer): there is nothing to wait for.
          if (!scrollTargetPendingRef.current) endPositioning();
          // Only while this jump still owns the list: a later jump's window is not replaced.
          if (openNewestInstead && jumpGenRef.current === thisJumpGen) {
            // ENG-58774: the anchored window held only hidden messages. Read the newest page from a
            // request rebuilt at the newest end, into an emptied list (state too: the ref is
            // re-synced from state on every render).
            // Like a jump's start: a read still in flight belongs to the window being left, so its
            // answer is dropped (generation) and its loading flags are released for the read below.
            jumpGenRef.current++;
            listOpGenRef.current++;
            loadingPrevMessagesRef.current = false;
            loadingMessagesRef.current = false;
            setLoadingMessages(false);
            setBottomLoading(false);
            setHasTargetMessageId(false);
            setNavigationLoading(false);
            // An offline cached paint may have set a scroll target the server answer took away.
            setScrollTargetId(null);
            reachedFirstMessage.current = false;
            messagesContentListRef.current = [];
            setMessagesList([]);
            msgRequestBuilder.current?.setMessageId(0);
            messageRequest.current = msgRequestBuilder.current?.build() || null;
            searchFallbackReadRef.current = navigatedFromSearch; // the read below sends no receipts
            endPositioning(); // runs a page deferred meanwhile, from the rebuilt request
            getPreviousMessages();
          }
        }
      };

      // Scrolls to a specific message by ID, centering it in the view
      // Uses position data from itemPositions map for precise scrolling
      const scrollToMessage = (messageId: string, retryCount: number = 0) => {
        if (messageListRef.current && messagesContentListRef.current.length > 0) {
          // Show loading indicator during scroll operation
          setNavigationLoading(true);

          const targetIndex = messagesContentListRef.current.findIndex(
            (msg) => String(msg.getId()) === messageId
          );

          if (targetIndex !== -1) {
            // Get the actual position of the target message
            const targetMessage = messagesContentListRef.current[targetIndex];
            const position = itemPositions.get(String(targetMessage.getId()));

            if (position) {
              // Calculate centered offset for the message
              // For inverted list, we need to position it from the top of the visible area
              const screenHeight = currentScrollPosition.current.scrollViewHeight || Dimensions.get('window').height;

              // Center the message: place it at middle of the screen
              // In inverted list: offset = message.y - (screenHeight/2 - messageHeight/2)
              const centeredOffset = Math.max(0, position.y - (screenHeight / 2) + (position.height / 2));

              // console.log(`📍 Scrolling to position-based offset ${centeredOffset.toFixed(1)}px for message ${messageId}`);
              messageListRef.current?.scrollToOffset({
                offset: centeredOffset,
                animated: true,
              });

              // Highlight after scroll animation starts
              setTimeout(() => {
                // console.log(`Highlighting message ${messageId} after position-based scroll`);
                if (!shouldSuppressHighlightRef.current) {
                  highlightMessage(messageId);
                }
                shouldSuppressHighlightRef.current = false;
                setNavigationLoading(false); // Clear loading when scroll completes
                endPositioning(); // positioned: paging and live auto-scroll may run again
              }, 150);
            } else {
              // Position not measured yet - retry with faster progressive delays (up to 5 times)
              if (retryCount < 5) {
                // Faster progressive delays: 100ms, 200ms, 300ms, 400ms, 500ms
                const delay = (retryCount + 1) * 100;
                // console.log(`Retrying scroll for message ${messageId} (attempt ${retryCount + 1}/5) after ${delay}ms - waiting for layout`);
                setTimeout(() => {
                  scrollToMessage(messageId, retryCount + 1);
                }, delay);
              } else {
                // Final fallback: use scrollToIndex with onScrollToIndexFailed handling for dynamic heights
                try {
                  messageListRef.current?.scrollToIndex({
                    index: targetIndex,
                    animated: true,
                    viewPosition: 0.5, // For inverted FlatList
                  });
                  // onScrollToIndexFailed will handle retry logic if this fails
                  setTimeout(() => {
                    if (!shouldSuppressHighlightRef.current) {
                      highlightMessage(messageId);
                    }
                    shouldSuppressHighlightRef.current = false;
                    setNavigationLoading(false); // Clear loading when scroll completes
                    endPositioning();
                  }, 250);
                } catch (scrollError) {
                  console.error('scrollToIndex failed immediately:', scrollError);
                  if (!shouldSuppressHighlightRef.current) {
                    highlightMessage(messageId);
                  }
                  shouldSuppressHighlightRef.current = false;
                  setNavigationLoading(false); // Clear loading on final failure
                  endPositioning();
                }
              }
            }
          } else {
            setNavigationLoading(false); // Clear loading since we're fetching
            getMessagesAroundId(messageId);
          }
        }
      };

      const getUpdatedPreviousMessages = () => {
        // For agent chats with no conversation loaded, don't fetch updated previous messages
        if (isAgenticUser && !parentMessageId && !agenticParentMessageIdRef.current) {
          return;
        }

        let messagesRequest = new CometChat.MessagesRequestBuilder().setLimit(50);
        if (user) messagesRequest = messagesRequest.setUID(user.getUid());
        if (group) messagesRequest = messagesRequest.setGUID(group.getGuid());

        messagesRequest.setTypes([MessageCategoryConstants.message]);
        messagesRequest.setCategories([MessageCategoryConstants.action]);
        messagesRequest.setMessageId(lastID.current);

        messagesRequest
          .build()
          .fetchNext()
          .then((updatedMessages: string | any[]) => {
            let tmpList = [...messagesContentListRef.current];
            for (let i = 0; i < updatedMessages.length; i++) {
              let condition = (msg: any) => msg.getId() == updatedMessages[i]?.actionOn.getId();
              let msgIndex = messagesContentListRef.current.findIndex(condition);
              if (msgIndex > -1) {
                tmpList[msgIndex] = updatedMessages[i]?.actionOn;
              }
            }
            // console.log("UPDATES LIST LENGTH", tmpList.length)
            // setMessagesList(tmpList);
            getNewMessages(tmpList);
          })
          .catch((e: any) => console.log("error while fetching updated msgs", e));
      };

      const getNewMessages = (updatedList: any[], cursor: number = lastID.current) => {
        let newRequestBuilder = msgRequestBuilder.current;
        newRequestBuilder?.setMessageId(cursor);
        const newRequest = newRequestBuilder?.build();
        // D3: page against the request's own limit, from a cursor that moves.
        const requestLimit = Number((newRequest as any)?.getLimit?.()) || 30;

        newRequest
          ?.fetchNext()
          .then((newMessages: any[]) => {
            const nextCursor = nextCatchUpCursor(newMessages, cursor, requestLimit);
            let cleanUpdatedList = [...updatedList];
            let finalOutput = CommonUtils.mergeArrays(newMessages.reverse(), cleanUpdatedList, [
              "id",
              "muid",
            ]);
            let tmpList = [...finalOutput];
            tmpList = tmpList.map((item: CometChat.BaseMessage, index) => {
              if (item.getCategory() === MessageCategoryConstants.interactive) {
                return item;
              } else {
                return item;
              }
            });
            if (isAtBottom() || isNearBottom()) {
              messagesContentListRef.current = tmpList;
              setMessagesList(tmpList);
              onLoad && onLoad([...messagesContentListRef.current].reverse());
              for (let i = 0; i < newMessages.length; i++) {
                if (newMessages[i].getSender()?.getUid() !== loggedInUser.current?.getUid()) {
                  bottomHandler(newMessages[i], true, true);
                  break;
                }
              }
            } else {
              /*****
               * If scroll is not at bottom or near bottom then add the messages to temporary list
               * lastID in onDisconnected will always be messagesList[0].getId() (state)
               * Example:
               * - unreadCount is already 2 (meaning not near bottom or at bottom)
               * - App is now in the background
               * - Someone sends 2 messages to the user
               * - User now puts the app in foreground and onConnected handler fetches the messages from lastID onwards
               * - unreadCount will now be 4
               * ****/
              const currentUnreadCount = tmpList.length - messagesContentListRef.current.length;
              temporaryMessageListRef.current = [];
              const currentUnreadMessages = tmpList.slice(0, currentUnreadCount);
              temporaryMessageListRef.current = [...currentUnreadMessages];
              setUnreadCount(temporaryMessageListRef.current.length);
            }
            if (nextCursor !== null) {
              lastID.current = nextCursor;
              getNewMessages(tmpList, nextCursor);
            }
            newRequestBuilder?.setMessageId(undefined);
          })
          .catch((e: any) => console.log("error while fetching updated msgs", e));
      };

      const templatesMap = useMemo(() => {
        const isAgenticUserCheck = isAgenticUser;
        const options = {
          textFormatters: textFormatters || [],
          enableMultipleAttachments,
          hideReplyOption: isAgenticUserCheck || hideReplyOption,
          hideReplyInThreadOption: isAgenticUserCheck || hideReplyInThreadOption,
          hideThreadSubscriptionOption: isAgenticUserCheck || hideThreadSubscriptionOption,
          // Without these three lines the four props above are inert: validateOption reads
          // them off `additionalParams`, which is THIS object, so a flag that never gets
          // forwarded is always undefined and the option always renders.
          hidePinMessageOption: isAgenticUserCheck || hidePinMessageOption,
          hideUnpinMessageOption: isAgenticUserCheck || hideUnpinMessageOption,
          hideSaveMessageOption: isAgenticUserCheck || hideSaveMessageOption,
          hideUnsaveMessageOption: isAgenticUserCheck || hideUnsaveMessageOption,
          hideShareMessageOption: isAgenticUserCheck || hideShareMessageOption,
          hideEditMessageOption: isAgenticUserCheck || hideEditMessageOption,
          hideTranslateMessageOption: isAgenticUserCheck || hideTranslateMessageOption,
          hideDeleteMessageOption: isAgenticUserCheck || hideDeleteMessageOption,
          hideReactionOption: isAgenticUserCheck || hideReactionOption,
          hideMessagePrivatelyOption: isAgenticUserCheck || hideMessagePrivatelyOption,
          hideCopyMessageOption: isAgenticUserCheck || hideCopyMessageOption,
          hideMessageInfoOption: isAgenticUserCheck || hideMessageInfoOption || !receiptsVisibility,
          hideFlagMessageOption: isAgenticUserCheck || hideFlagMessageOption,
          // The gate calls this one `hideReportMessageOption` while the public prop is
          // `hideFlagMessageOption` — same option, two names. Report was hidden anyway, but by
          // a post-filter further down rather than by the gate, leaving the gate's branch dead.
          // Forwarded under both names so the two agree and the option is never built in the
          // first place; the post-filter stays as the belt to this braces.
          hideReportMessageOption: isAgenticUserCheck || hideFlagMessageOption,
          hideMarkAsUnreadOption: isAgenticUserCheck || hideMarkAsUnreadOption,
          hideGroupActionMessages,
          onReplyClick: (messageId: string) => {
            scrollToMessage(messageId);
          },
        };
        let _formatters = textFormatters || [];
        let tempTemplates: CometChatMessageTemplate[] =
          templates && templates.length
            ? templates
            : [
              ...ChatConfigurator.dataSource.getAllMessageTemplates(mergedTheme, options),
              ...addTemplates,
            ];
        //for internal use only
        const streamTemplate = internalMessageDataSource.getStreamMessageTemplate(
          mergedTheme,
          options
        );

        if (isAgenticUserCheck) {
          tempTemplates.push(streamTemplate);
        }

        let templatesMapTemp = new Map<string, CometChatMessageTemplate>();

        tempTemplates.forEach((template) => {
          if (hideGroupActionMessages && template.type === MessageTypeConstants.groupMember) return;
          if (templatesMapTemp.get(`${template.category}_${template.type}`)) return;
          templatesMapTemp.set(`${template.category}_${template.type}`, template);
        });

        return templatesMapTemp;
      }, [
        mergedTheme,
        templates,
        addTemplates,
        isAgenticUser,
        hideReplyInThreadOption,
        hideThreadSubscriptionOption,
        hidePinMessageOption,
        hideUnpinMessageOption,
        hideSaveMessageOption,
        hideUnsaveMessageOption,
        hideShareMessageOption,
        hideEditMessageOption,
        hideTranslateMessageOption,
        hideDeleteMessageOption,
        hideReactionOption,
        hideMessagePrivatelyOption,
        hideCopyMessageOption,
        hideMessageInfoOption,
        hideGroupActionMessages,
        receiptsVisibility,
      ]);

      const getPlainString = (underlyingText: string, messageObject: CometChat.BaseMessage) => {
        let _plainString = underlyingText;

        let regexes: Array<RegExp> = [];
        let users: any = {};

        let edits: Array<{
          endIndex: number;
          replacement: string;
          startIndex: number;
          user: SuggestionItem;
        }> = [];

        let allFormatters = [...(textFormatters || [])];
        let mentionsTextFormatter = ChatConfigurator.getDataSource().getMentionsFormatter(
          loggedInUser.current ?? undefined
        );
        allFormatters.push(mentionsTextFormatter);

        allFormatters.forEach((formatter, key) => {
          regexes.push(formatter.getRegexPattern());
          let suggestionUsers = formatter.getSuggestionItems();
          if (formatter instanceof CometChatMentionsFormatter) {
            let mentionUsers =
              (messageObject?.getMentionedUsers && messageObject?.getMentionedUsers()).map(
                (item: { getUid: () => any; getName: () => string }) =>
                  new SuggestionItem({
                    id: item.getUid(),
                    name: item.getName(),
                    promptText: "@" + item.getName(),
                    trackingCharacter: "@",
                    underlyingText: `<@uid:${item.getUid()}>`,
                    hideLeadingIcon: false,
                  })
              ) || [];
            suggestionUsers = [...suggestionUsers, ...mentionUsers];
          }
          suggestionUsers?.length > 0 &&
            suggestionUsers.forEach((item: any) => (users[item.underlyingText] = item));
        });

        regexes.forEach((regex) => {
          let match;
          while ((match = regex.exec(_plainString)) !== null) {
            const user = users[match[0]];
            if (user) {
              edits.push({
                startIndex: match.index,
                endIndex: regex.lastIndex,
                replacement: user.promptText,
                user,
              });
            }
          }
        });

        // Sort edits by startIndex to apply them in order
        edits.sort((a, b) => a.startIndex - b.startIndex);

        // Get an array of the entries in the map using the spread operator
        const entries = [...edits].reverse();

        // Iterate over the array in reverse order
        entries.forEach(({ endIndex, replacement, startIndex, user }) => {
          let pre = _plainString.substring(0, startIndex);
          let post = _plainString.substring(endIndex);

          _plainString = pre + replacement + post;
        });

        return _plainString;
      };

      // Read through a ref: playNotificationSound reaches the SDK/UI listeners, which are
      // registered once, so with [] deps it kept the sound props from the FIRST render and a
      // later change to them never took effect.
      const soundPropsRef = useRef({ disableSoundForMessages, customSoundForMessages });
      soundPropsRef.current = { disableSoundForMessages, customSoundForMessages };

      // Incoming messages only, as documented. The composer owns the send sound: playing
      // 'outgoingMessage' here as well made the composer's sound props ineffective, made this
      // list's "incoming" switch mute sends too, and would double the chime now that the
      // composer's own sound works (GitHub #117).
      const playNotificationSound = useCallback((message: any) => {
        const soundProps = soundPropsRef.current;
        if (soundProps.disableSoundForMessages) return;
        if (message?.category !== MessageCategoryConstants.message) return;
        if (loggedInUser.current?.getUid() === message?.sender?.uid) return;

        CometChatSoundManager.play("incomingMessage", soundProps.customSoundForMessages);
      }, []);

      const markMessageAsRead = (message: any) => {
        if (
          !message?.readAt &&
          message?.getSender?.()?.getUid() !== loggedInUser.current?.getUid()
        ) {
          CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, { message });
          CometChat.markAsRead(message).catch((error: any) => {
            console.log("Error", error);
            onError && onError(error);
            // errorHandler(error);
          });
        }
      };
      /**
       * Marks a specific message as unread in the conversation.
       * This function calls the CometChat SDK to mark the message as unread,
       * updates the conversation's unread count, and emits events to notify
       * other components of the conversation update. It also sets the new
       * message indicator to appear above this message.
       * @param message - The message to mark as unread
       */
      const markMessageAsUnread = (message: CometChat.BaseMessage) => {
        CometChat.markMessageAsUnread(message).then(
          (response: any) => {
            setShowMessageOptions([]);
            setHasManuallyMarkedUnread(true);
            let convId: string = "";
            let conversationType: string = "";
            if (user) {
              convId = user?.getUid();
              conversationType = CometChat.RECEIVER_TYPE.USER;
            } else if (group) {
              convId = group?.getGuid();
              conversationType = CometChat.RECEIVER_TYPE.GROUP;
            }
            //getting convesation using conversationId=Uid and conversationType
            getConversationIfExists(convId, conversationType).then((conversation) => {
              if (!conversation) return;
              // Emitting conversation update event
              CometChatUIEventHandler.emitConversationEvent(
                CometChatConversationEvents.ccUpdateConversation,
                { conversation }
              );
              setUnreadCount(conversation.getUnreadMessageCount());
              setNewMessageIndicatorId(message.getId().toString());
            }).catch((error) => {
              console.log("Error fetching conversation after marking as unread", error);
            });
          },
          (error: any) => {
            console.log("Error marking as unread", error);
            // Offline this fails every time: nothing is left half-done on screen (UIK-MUT-01).
            if (isOfflineOn()) setShowMessageOptions([]);
          }
        );
      };

      function checkMessageInSameConversation(message: CometChat.BaseMessage | any): boolean {
        return (
          (message?.getReceiverType() == ReceiverTypeConstants.user &&
            user &&
            user?.getUid() == message.getReceiver()?.["uid"]) ||
          (message?.getReceiverType() == ReceiverTypeConstants.group &&
            message.getReceiverId() &&
            group &&
            group?.getGuid() == message.getReceiverId()) ||
          false
        );
      }

      function messageToSameConversation(message: CometChat.BaseMessage): boolean {
        return (
          (message?.getReceiverType() == ReceiverTypeConstants.user &&
            user &&
            user?.getUid() == message.getReceiverId()) ||
          (message?.getReceiverType() == ReceiverTypeConstants.group &&
            message.getReceiverId() &&
            group &&
            group?.getGuid() == message.getReceiverId()) ||
          false
        );
      }
      useEffect(() => {
        if (isAgenticUser && parentMessageId && !conversationId.current) {
          conversationId.current = parentMessageId;
        }
      }, [parentMessageId, isAgenticUser]);

      // Handle scrolling to highlighted message when FlatList layout is complete
      useEffect(() => {
        let rafId: number | undefined;

        if (scrollTargetId && messagesList.length > 0) {
          rafId = requestAnimationFrame(() => {
            scrollToMessage(scrollTargetId);
            setScrollTargetId(null);
          });
        }

        return () => {
          if (rafId) cancelAnimationFrame(rafId);
        };
      }, [scrollTargetId, messagesList.length]);

      function checkSameConversation(message: CometChat.BaseMessage): boolean {
        if ((message as any).isStreamMessage) {
          if (isAgenticUser) {
            return (message as any).targetMessageId === agenticParentMessageIdRef.current;
          }
          return true;
        }

        if (isAgenticUser) {
          if (agenticParentMessageIdRef.current) {
            return (
              message.getParentMessageId &&
              String(message.getParentMessageId()) === String(agenticParentMessageIdRef.current)
            );
          }
          return false;
        }

        return (
          (conversationId.current && message.getConversationId() === conversationId.current) ||
          (message.getSender()?.getUid() === user?.getUid() &&
            message.getReceiverType() == CometChatUiKitConstants.ReceiverTypeConstants.user) ||
          checkMessageInSameConversation(message) ||
          messageToSameConversation(message)
        );
      }

      function isNearBottom() {
        const { layoutHeight, scrollViewHeight, y }: any = currentScrollPosition.current;

        // In an inverted list, scrolling up moves the user towards the top of the scrollable area,
        // which is actually the "bottom" of the visible chat (since it's inverted).
        let scrollPos = y; // 'y' is how far the user has scrolled from the top of the full content.

        // Calculate how far the user is from the top of the scrollable content (which is visually
        // the "bottom" in an inverted list) as a percentage of the total height.
        if (!layoutHeight) {
          return true;
        }

        // If we have navigated from search and are viewing old messages, we are NOT near bottom
        if (navigatedFromSearch && hasTargetMessageId) {
          return false;
        }

        let scrollPosFromTopInPercentage = (scrollPos / layoutHeight) * 100;

        // If the user has scrolled to within 30% from the top (which is the "bottom" in this case),
        // we consider them to be near the bottom of the list (since it's inverted).
        if (scrollPosFromTopInPercentage <= 30) {
          return true;
        }
        return false;
      }

      const newMessage = (newMessage: any, isReceived = true) => {
        let baseMessage = newMessage as CometChat.BaseMessage;

        // Offline: a message the SDK's catch-up sweep delivered goes into its sorted place with no
        // sound, no unread +1 and no per-message receipt (UIK-SYNC-02). Only the offline SDK
        // stamps SYNC, so this never runs with offline off.
        if (isReceived && isSyncDelivered(newMessage)) {
          insertSyncedMessage(newMessage);
          return;
        }

        // ENG-58774: a live message the list's filter excludes (a group-member notice with
        // hideGroupActionMessages, a type an integrator's builder leaves out) never enters the list:
        // no row, no unread +1, no delivered/read receipt, no sound. A reply in the main list still
        // goes on to bump its parent's count, and the user's own composed messages always show.
        if (
          isLiveMessageFiltered(sweepFilterRef.current, newMessage, {
            loggedInUid: loggedInUser.current?.getUid?.(),
            inThread: !!parentMessageId,
          })
        ) {
          // Still marked read when it reached this chat with the reader at its newest end (nothing
          // held back): else the server's unread count and the conversation list's badge grow
          // behind an open chat for a message the list never shows. Not after the user marked a
          // message unread: a message they cannot see must not undo that.
          if (
            isReceived &&
            !hasManuallyMarkedUnreadRef.current &&
            belongsToThisList(newMessage) &&
            !positioningRef.current &&
            temporaryMessageListRef.current.length === 0 &&
            (isAtBottom() || isNearBottom()) &&
            newMessage.getSender?.()?.getUid?.() !== loggedInUser.current?.getUid?.()
          ) {
            // Quietly: a failed mark on a message the user never saw is not the integrator's error.
            CometChat.markAsRead(newMessage).catch((e: any) => console.log("Error marking message as read", e));
            CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, { message: newMessage });
          }
          return;
        }

        // Cases 2b/4b — a message I sent from ANOTHER of my devices. Sending subscribes me
        // wherever I sent it from, but this copy came over the socket and carries no flag, so
        // without this my own message reads "Subscribe" here until a refetch. Checked BEFORE
        // the reply rules and short-circuits them: "I sent this" already settles the question,
        // and a root message has no parentMessageId for the block below to notice at all.
        const ownIncoming =
          isReceived &&
          applyOwnIncomingMessage(baseMessage, loggedInUser.current?.getUid() ?? null);

        // Case 3 plus the socket-`false` correction (§3.4). A reply off the socket carries no
        // threadSubscribed flag, so it must be stamped from the thread's authority: mentioned
        // → subscribed and publish; otherwise inherit whatever the parent currently says.
        // Prefer the `parentMessage` prop — in a thread view it IS the authority; fall back to
        // finding it in the list, which is the main-list case where it may be absent entirely.
        if (!ownIncoming && isReceived && baseMessage?.getParentMessageId?.()) {
          const parentId = Number(baseMessage.getParentMessageId());
          const parent =
            (Number(parentMessage?.getId?.()) === parentId ? parentMessage : null) ??
            messagesContentListRef.current.find(
              (msg: any) => Number(msg?.getId?.()) === parentId
            ) ??
            null;
          applyIncomingReply(baseMessage, parent, loggedInUser.current?.getUid() ?? null);
        }

        if (baseMessage.getCategory() === MessageCategoryConstants.interactive) {
          //todo show unsupported bubble
        }

        if (isAgenticUser) {
          // A 1:1 agent conversation only ever contains user-receiver messages. Reject
          // anything addressed to a group (e.g. a group agent reply that reached this
          // listener) — otherwise a top-level group message matches the parent-id check
          // below (String(undefined) === String(undefined)) and leaks into the 1:1 chat.
          //
          // In a 1:1 agent chat the `parentMessageId` prop is undefined, but messages
          // from the 2nd onward are stamped with the first message's id (the thread
          // root), tracked in agenticParentMessageIdRef. Accept those too, otherwise
          // every message after the first is filtered out until a remount refetch.
          const agenticParentId = agenticParentMessageIdRef.current;
          if (
            baseMessage.getReceiverType?.() === ReceiverTypeConstants.user &&
            (String(baseMessage.getParentMessageId()) === String(parentMessageId) ||
              String(baseMessage.getId()) === String(parentMessageId) ||
              (agenticParentId !== undefined &&
                (String(baseMessage.getParentMessageId()) === String(agenticParentId) ||
                  String(baseMessage.getId()) === String(agenticParentId))))
          ) {
            CometChat.markAsDelivered(newMessage).catch((error: any) => {
              console.log("Error marking message as delivered", error);
            });
            bottomHandler(newMessage, isReceived);
          } else {
            return;
          }
        } else {
          const inSameConversation =
            checkSameConversation(baseMessage) ||
            checkMessageInSameConversation(baseMessage) ||
            messageToSameConversation(baseMessage);
          if (inSameConversation) {
            if (user) {
              CometChat.markConversationAsDelivered(user.getUid(), CometChat.RECEIVER_TYPE.USER).catch((error: any) => {
                console.log("Error marking conversation as delivered", error);
              });
            } else if (group) {
              CometChat.markConversationAsDelivered(group.getGuid(), CometChat.RECEIVER_TYPE.GROUP).catch((error: any) => {
                console.log("Error marking conversation as delivered", error);
              });
            }
            if (!parentMessageId && newMessage.getParentMessageId()) {
              const parentId = String(
                newMessage.getParentMessageId
                  ? newMessage.getParentMessageId()
                  : newMessage.parentMessageId
              );
              let index = messagesContentListRef.current.findIndex(
                (msg) => String(msg.getId ? msg.getId() : msg.id) === parentId
              );
              if (index !== -1 && messagesContentListRef.current[index]) {
                let oldMsg: CometChat.BaseMessage = CommonUtils.clone(
                  messagesContentListRef.current[index]
                );
                oldMsg.setReplyCount(oldMsg.getReplyCount() ? oldMsg.getReplyCount() + 1 : 1);
                let tmpList = [...messagesContentListRef.current];
                tmpList[index] = oldMsg;
                messagesContentListRef.current = tmpList;
                onLoad && onLoad([...messagesContentListRef.current].reverse());
                setMessagesList(tmpList);
              }
              return;
            }

            bottomHandler(newMessage, isReceived);
          }
        }

        playNotificationSound(newMessage);
      };

      const isAtBottom = () => {
        //0 or null
        const atBottom = !currentScrollPosition.current.y || currentScrollPosition.current.y === 0;
        return atBottom;
      };

      const bottomHandler = (
        newMessage: CometChat.BaseMessage | any,
        isReceived = false,
        skipAddToList = false
      ) => {
        if (newMessage?.isStreamMessage) {
          if (!skipAddToList) {
            addToMessageList(newMessage);
          }
          scrollToBottom();
          return;
        }

        // Thread mismatch check — must run BEFORE the sender check to prevent
        // messages from appearing in the wrong context (main list vs thread)
        // when the same user is logged in on multiple devices.
        //
        // Exception: in a 1:1 agent chat the `parentMessageId` prop is undefined,
        // but messages from the 2nd onward carry the agent thread-root id (tracked
        // in agenticParentMessageIdRef). Those belong in this list, so don't treat
        // them as a thread mismatch — otherwise every message after the first is
        // dropped here until a remount refetch.
        const isAgenticThreadRootMessage =
          isAgenticUser &&
          !parentMessageId &&
          agenticParentMessageIdRef.current !== undefined &&
          String(newMessage.getParentMessageId()) ===
            String(agenticParentMessageIdRef.current);
        if (
          (!parentMessageId &&
            newMessage.getParentMessageId() &&
            !isAgenticThreadRootMessage) ||
          (parentMessageId && !newMessage.getParentMessageId()) ||
          (parentMessageId &&
            newMessage.getParentMessageId() &&
            parentMessageId != newMessage.getParentMessageId())
        ) {
          return;
        }

        if (
          (newMessage.getSender()?.getUid() || newMessage?.["sender"]?.["uid"]) ==
          loggedInUser.current?.["uid"]
        ) {
          if (!skipAddToList) {
            addToMessageList(newMessage);
          }
          scrollToBottom();
          return;
        }
        if (!isReceived) {
          return;
        }
        if (positioningRef.current) {
          // A jump or start-from-unread window is still being scrolled to its anchor: following
          // this message to the bottom would end the list at the newest messages. It waits with
          // the others that arrived while reading older ones.
          if (!skipAddToList) temporaryMessageListRef.current = [newMessage, ...temporaryMessageListRef.current];
          setUnreadCount((prev) => prev + 1);
          return;
        }
        if (isAtBottom() || isNearBottom() || scrollToBottomOnNewMessages) {
          if (!skipAddToList) {
            addToMessageList(newMessage);
          }
          scrollToBottom();
          
          markMessageAsRead(newMessage);
          latestMessageRef.current = newMessage;
        } else {
          const lastMsg = messagesContentListRef.current[0];

          // Helper to process the message after checking conversation state
          const processMessage = (isSequenceCorrect: boolean) => {
            if (isSequenceCorrect && temporaryMessageListRef.current.length === 0) {
              if (!skipAddToList) addToMessageList(newMessage);
              latestMessageRef.current = newMessage;
            } else {
              temporaryMessageListRef.current = [newMessage, ...temporaryMessageListRef.current];
            }
            setUnreadCount((prev) => prev + 1);
          };

          let conversationWith = "";
          const conversationType = newMessage.getReceiverType();

          if (conversationType === CometChat.RECEIVER_TYPE.USER) {
            const senderUid = newMessage.getSender()?.getUid();
            conversationWith =
              senderUid === loggedInUser.current?.getUid()
                ? newMessage.getReceiverId()
                : senderUid;
          } else {
            conversationWith = newMessage.getReceiverId();
          }

          /**
           * Sequence Integrity Check for New Message Handling
           *
           * Purpose:
           * Ensures message sequence integrity when appending new messages to the chat list while the user is scrolled up.
           * Prevents silent gaps in the conversation history due to network latency or missed real-time events.
           *
           * Implementation:
           * Fetches the latest conversation state from the server to compare the local last message ID with the server's last message ID.
           * If they match, the sequence is intact and the message can be safely appended to the visible list.
           * If they differ, a gap exists, and the message is buffered in the temporary list to prompt the user to load missing messages.
           *
           * Performance Considerations:
           * This asynchronous operation is conditionally executed only when the user is not at the bottom of the chat,
           * minimizing unnecessary network calls during active scrolling or bottom-positioned interactions.
           * A fallback mechanism reverts to local state comparison if the network request fails, ensuring robustness.
           */
          getConversationIfExists(conversationWith, conversationType)
            .then((conversation) => {
              if (!conversation) {
                // No conversation yet (fresh user) — treat as sequence correct
                processMessage(true);
                return;
              }
              const convLastMsg = conversation?.getLastMessage();
              // Check if the last message in our list matches the conversation's last message
              // This ensures we don't have a gap
              // THE CORE LOGIC:
              // Does the ID of the last message in our list (lastMsg)
              // MATCH the ID of the last message the server knows about (convLastMsg)?
              const isSequenceCorrect =
                lastMsg && convLastMsg && lastMsg.getId() === convLastMsg.getId();
              processMessage(isSequenceCorrect);
            })
            .catch((e) => {
              console.log("Error fetching conversation in bottomHandler", e);
              // Fall back to checking our local variable latestMessageRef.
              const isLatest =
                lastMsg &&
                latestMessageRef.current &&
                lastMsg.getId() === latestMessageRef.current.getId();
              processMessage(isLatest);
            });
        }
      };

      const addToMessageList = async (newMessage: CometChat.BaseMessage) => {
        // Handle incoming messages and prevent duplicate key errors
        if (isAgenticUser && !conversationId.current) {
          if (newMessage.getConversationId()) {
            conversationId.current = newMessage.getConversationId();
          } else if (!parentMessageId) {
            const msgId = newMessage.getId();
            if (msgId) {
              conversationId.current = `${loggedInUser.current?.getUid()}_${user?.getUid()}_${msgId}`;
            }
          }
        } else if (!conversationId.current && newMessage.getConversationId()) {
          conversationId.current = newMessage.getConversationId();
        }

        // Prevent duplicate messages by checking existing messages
        if (!isAgenticUser) {
          try {
            const incomingId = typeof (newMessage as any)?.getId === 'function' ? (newMessage as any).getId() : (newMessage as any)?.id;
            const incomingMuid = (newMessage as any)?.muid || (typeof (newMessage as any)?.getMuid === 'function' ? (newMessage as any).getMuid() : undefined);
            const existingIndex = messagesContentListRef.current.findIndex((m: any) => {
              const mid = typeof m?.getId === 'function' ? m.getId() : m?.id;
              const mmuid = m?.muid || (typeof m?.getMuid === 'function' ? m.getMuid() : undefined);
              return (
                (incomingId && mid && String(mid) === String(incomingId)) ||
                (incomingMuid && mmuid && String(mmuid) === String(incomingMuid))
              );
            });
            if (existingIndex !== -1) {
              // Update existing message instead of duplicating
              const updatedList = [...messagesContentListRef.current];
              updatedList[existingIndex] = CommonUtils.clone(newMessage);
              messagesContentListRef.current = updatedList;
              onLoad && onLoad([...messagesContentListRef.current].reverse());
              setMessagesList(updatedList);
              return;
            }
          } catch (e) {
            console.log("Error in message de-duplication:", e);
          }
        }

        const isStreamMessage = (newMessage as any).isStreamMessage;
        const targetMessageId = (newMessage as any).targetMessageId;
        if (isStreamMessage && targetMessageId) {
          const targetId = String(targetMessageId);
          let userMsgIdx = messagesContentListRef.current.findIndex(
            (msg) => String(msg.getId()) === targetId
          );
          let updatedList;
          if (userMsgIdx !== -1) {
            updatedList = [...messagesContentListRef.current].filter(
              (msg, idx) =>
                !(
                  idx === userMsgIdx - 1 &&
                  (msg as any).isStreamMessage &&
                  (msg as any).targetMessageId === targetId
                )
            );
            updatedList.splice(userMsgIdx, 0, newMessage);
            messagesContentListRef.current = updatedList;
            onLoad && onLoad([...messagesContentListRef.current].reverse());
            setMessagesList(updatedList);
            return;
          }
        }
        // Check for message sequence gaps and skip for own messages
        const isOwnMessage = (newMessage.getSender()?.getUid() || (newMessage as any)?.["sender"]?.["uid"]) === loggedInUser.current?.["uid"];

        if (!isOwnMessage &&
          latestMessageRef.current !== null &&
          messagesContentListRef.current.length > 0
        ) {
          const firstMsg = messagesContentListRef.current[0];
          const firstMsgId = firstMsg?.getId?.();
          const firstMsgMuid = firstMsg?.getMuid?.() || (firstMsg as any)?.muid;
          const latestMsgId = latestMessageRef.current?.getId?.();
          const latestMsgMuid = latestMessageRef.current?.getMuid?.() || (latestMessageRef.current as any)?.muid;

          const hasGap = (firstMsgId && latestMsgId && String(firstMsgId) !== String(latestMsgId)) &&
            (firstMsgMuid && latestMsgMuid && String(firstMsgMuid) !== String(latestMsgMuid));

          if (hasGap) {
            // A gap means our list is behind the server. Rebuild it from the server,
            // then only prepend the incoming message if the rebuilt page didn't
            // already include it. This avoids the double-insert that caused the
            // duplicate, while still covering the race where the read API hasn't
            // caught up with the just-received message yet.
            reachedFirstMessage.current = false;
            msgRequestBuilder.current?.setMessageId(0);
            messageRequest.current = msgRequestBuilder.current?.build() || null;
            messagesContentListRef.current = [];
            await getPreviousMessages();

            const incomingId = newMessage?.getId?.() ?? (newMessage as any)?.id;
            const incomingMuid =
              (newMessage as any)?.muid ??
              (typeof newMessage?.getMuid === "function" ? newMessage.getMuid() : undefined);
            const alreadyPresent = messagesContentListRef.current.some((msg: any) => {
              const mid = typeof msg?.getId === "function" ? msg.getId() : msg?.id;
              const mmuid = (msg as any)?.muid ?? (typeof msg?.getMuid === "function" ? msg.getMuid() : undefined);
              return (
                (incomingId != null && mid != null && String(mid) === String(incomingId)) ||
                (incomingMuid != null && mmuid != null && String(mmuid) === String(incomingMuid))
              );
            });

            if (!alreadyPresent) {
              messagesContentListRef.current = [newMessage, ...messagesContentListRef.current];
            }

            // Capture the snapshot synchronously — see note on the own-message append
            // below: the deferred (rAF) setMessagesList must not re-read the ref, which
            // an intervening render can clobber back to the pre-append state.
            const gapNextList = messagesContentListRef.current;
            latestMessageRef.current = gapNextList[0] ?? newMessage;
            onLoad && onLoad([...gapNextList].reverse());
            batchStateUpdates(() => {
              setMessagesList([...gapNextList]);
              if (hideScrollToBottomButton === false && unreadCount < 1 && !hasTargetMessageId) {
                setHideScrollToBottomButton(true);
              }
            });
            aMessageWasSentByMeRef.current = true;
            return;
          }
        }
        const nextList = [newMessage, ...messagesContentListRef.current];
        messagesContentListRef.current = nextList;
        onLoad && onLoad([...nextList].reverse());
        // Update latestMessageRef for gap detection
        latestMessageRef.current = newMessage;

        // Batch state updates for better performance.
        // NOTE: batchStateUpdates defers to the next animation frame. Capture the list
        // in `nextList` and commit THAT — do not re-read messagesContentListRef.current
        // inside the rAF. An intervening render (e.g. the composer clearing its reply
        // preview after sending a quoted reply) re-syncs the ref from state via the
        // `messagesContentListRef.current = orderedMessagesList` line below, which would
        // drop this just-appended message before the deferred setMessagesList runs.
        batchStateUpdates(() => {
          setMessagesList([...nextList]);
          if (hideScrollToBottomButton === false && unreadCount < 1 && !hasTargetMessageId) {
            setHideScrollToBottomButton(true);
          }
        });
        aMessageWasSentByMeRef.current = true;
      };

      const markParentMessageAsRead = (message: CometChat.BaseMessage) => {
        let condition: (value: any, index: number, obj: any[]) => unknown;
        condition = (msg) => msg.getId() == message?.["parentMessageId"];
        let msgIndex = messagesList.findIndex(condition);
        if (msgIndex > -1) {
          let tmpList = [...messagesList];
          if (message.getCategory() === MessageCategoryConstants.interactive) {
            //todo show unsupported bubble
          }
          tmpList[msgIndex]?.setUnreadReplyCount(0);
          messagesContentListRef.current = tmpList;
          onLoad && onLoad([...messagesContentListRef.current].reverse());
          setMessagesList(tmpList);
        }
      };

      /**
       * @param pinSaveAuthoritative the incoming message IS the answer about pin/save state,
       *        including the absence that means "no longer pinned". True for the pin/save
       *        paths; false for an ordinary edit, whose response omits those fields entirely.
       */
      const messageEdited = (
        editedMessage: CometChat.BaseMessage,
        withMuid: boolean = false,
        pinSaveAuthoritative: boolean = false
      ) => {
        let condition: (value: any, index: number, obj: any[]) => unknown;
        // D2: null-safe — two rows that both lack the identity are never the same message.
        if (withMuid) {
          condition = (msg) => sameMessageByMuid(msg, editedMessage);
        } else condition = (msg) => sameMessageById(msg, editedMessage);
        let msgIndex = messagesContentListRef.current.findIndex(condition);
        if (msgIndex > -1) {

          let tmpList = [...messagesContentListRef.current];
          if (editedMessage.getCategory() === MessageCategoryConstants.interactive) {
            //todo show unsupported bubble
          }
          // Two opposite readings of the same silence, so the two paths cannot share a rule.
          //
          // An EDIT response is a MINIMAL message carrying no pinnedAt / savedAt / pinnedBy:
          // its silence means "not mentioned", so those must be carried across or both
          // indicators vanish until the next fetch (ENG-38183).
          //
          // A PIN/UNPIN/SAVE/UNSAVE answer is the reverse: silence on pinnedAt means "no
          // longer pinned", so carrying the old value leaves the glyph on screen forever.
          // That path also must not swap the response INTO the list — it is partial and has
          // no muid, which changed the row key and remounted the whole bubble, reloading its
          // images on every pin. Instead keep the complete copy we hold and take only the
          // pin/save answer off the response; the quote rides along for free (ENG-38176).
          const replacement = pinSaveAuthoritative
            ? applyPinSaveAnswer(messagesContentListRef.current[msgIndex], editedMessage)
            : carryPinSaveAttrs(
                CommonUtils.clone(editedMessage),
                messagesContentListRef.current[msgIndex]
              );

          // The author default, applied at the one chokepoint every NON-FETCH replace goes
          // through — a send reconciling, an edit, a pin/save.
          //
          // None of those payloads ever carries threadSubscribed (the API populates it on
          // FETCHED messages only), so an absent flag HERE cannot mean "unsubscribed" — it
          // only means the response was silent. And if I sent the message, the server has me
          // subscribed to its thread. So filling the gap is reading the server's rule, not
          // guessing.
          //
          // Ordering is what makes it safe: the carry above runs FIRST, so an explicit false
          // — which is what a deliberate unsubscribe leaves on the held copy — is preserved
          // and never overwritten here. Only a genuinely absent value is filled.
          //
          // Doing it here rather than in the send handler is deliberate: stamping the send
          // RESPONSE only helps if that object survives into the list, and it does not — this
          // function replaces the list entry with a clone. The entry is what every surface
          // reads, so the entry is what has to carry the flag.
          // `!== true` rather than `=== undefined`: the SDK normalises the wire value, so an
          // unmentioned flag arrives as an explicit `false`, never as undefined. Checking for
          // undefined meant this never fired — verified from device logs, which showed the
          // replacement carrying `flag= false` on every composer send.
          //
          // That normalisation is also why the replacement alone cannot be trusted: on it,
          // "the response said nothing" and "the user deliberately unsubscribed" are the SAME
          // `false`. The comment above claimed the carry preserved an explicit false, but
          // preserveThreadSubscribed only ever raises false -> true; it never marks a false as
          // deliberate. So read the HELD copy, the one place the distinction survives —
          // ccThreadSubscriptionChanged stamps it there on an explicit unfollow. Without this,
          // unfollowing your own thread and then pinning, saving or editing that message put
          // you silently back to Following.
          const heldThreadSubscribed = (
            messagesContentListRef.current[msgIndex] as any
          )?.isThreadSubscribed?.();
          if (
            heldThreadSubscribed !== false &&
            (replacement as any)?.threadSubscribed !== true
          ) {
            const senderUid = (replacement as any)?.getSender?.()?.getUid?.();
            const me = loggedInUser.current?.getUid();
            if (me && senderUid === me) {
              (replacement as any).threadSubscribed = true;
            }
          }

          tmpList[msgIndex] = replacement;
          messagesContentListRef.current = tmpList;
          onLoad && onLoad([...messagesContentListRef.current].reverse());
          setMessagesList(tmpList);
        }
      };

      const removeMessage = (message: CometChat.BaseMessage) => {
        let msgIndex = messagesList.findIndex((msg) => msg.getId() == message.getId());
        if (msgIndex == -1) return;

        let tmpList = [...messagesList];
        tmpList.splice(msgIndex, 1);
        messagesContentListRef.current = tmpList;
        onLoad && onLoad([...messagesContentListRef.current].reverse());
        setMessagesList(tmpList);
      };

      const deleteMessage = (message: CometChat.BaseMessage) => {
        // Offline ON (gate read once): a failed delete also shows today's error notice (ENG-41199).
        const offlineOn = isOfflineOn();
        CometChat.deleteMessage(message.getId().toString())
          .then((res: any) => {
            CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageDeleted, {
              message: res,
            });
            setShowMessageOptions([]);
            setShowDeleteModal(false);
            deleteItem.current = undefined;
          })
          .catch((rej: any) => {
            deleteItem.current = undefined;
            setShowDeleteModal(false);
            onError && onError(rej);
            const errorText = offlineMutationErrorText(offlineOn, t);
            if (errorText) showToast(errorText);
          });
      };

      /**
       * Runs one pin/save write and folds the server's answer back into the list.
       *
       * ponytail: NOT optimistic. §7.4 asks for an optimistic flip with a revert
       * path, but every one of these calls resolves with the FULL updated message,
       * so applying that is both simpler and strictly more correct than guessing
       * the new state and reconciling later. It costs one round trip of latency
       * behind a modal the user just tapped through, and it deletes an entire
       * class of bug (stale optimistic state after a failed revert). Revisit if
       * the wait ever reads as lag on a slow network.
       */
      const runPinSaveAction = (
        message: CometChat.BaseMessage,
        action: "pin" | "unpin" | "save" | "unsave"
      ) => {
        const call =
          action === "pin"
            ? sdkPinMessage
            : action === "unpin"
              ? sdkUnpinMessage
              : action === "save"
                ? sdkSaveMessage
                : sdkUnsaveMessage;

        const successKey =
          action === "pin"
            ? "MESSAGE_PINNED"
            : action === "unpin"
              ? "MESSAGE_UNPINNED"
              : action === "save"
                ? "MESSAGE_SAVED"
                : "MESSAGE_UNSAVED";

        const ccEvent =
          action === "pin"
            ? MessageEvents.ccMessagePinned
            : action === "unpin"
              ? MessageEvents.ccMessageUnpinned
              : action === "save"
                ? MessageEvents.ccMessageSaved
                : MessageEvents.ccMessageUnsaved;

        call(message.getId())
          .then((updated: CometChat.BaseMessage) => {
            // The response body IS the answer about pin/save state on THIS device — including
            // the absence that means "no longer pinned". Marking it authoritative is what makes
            // unpin/unsave update the UI: otherwise carryPinSaveAttrs copies the old pinnedAt /
            // savedAt back onto the response and the glyph never clears. (Pin/save hid this —
            // they only ADD a field, so there is nothing for the carry to wrongly restore.)
            // The authoritative branch still carries `quotedMessage` across, which the pin
            // response drops and a pinned REPLY needs (ENG-38176).
            messageEdited(updated, false, true);
            CometChatUIEventHandler.emitMessageEvent(ccEvent, { message: updated });
            showToast(t(successKey) ?? successKey);
          })
          .catch(async (error: any) => {
            // Branch on the REAL backend codes (see PinSaveHelper.PinSaveErrors —
            // the design doc's names do not exist). Order matters: moderation
            // rejections must not be reported as permission problems.
            let messageText: string;
            if (isPermissionError(error) && isModerationPending(message)) {
              // Same 403 as a real permission refusal, different cause (ENG-38901). The
              // options are offered on a pending message deliberately — the check clears in
              // about two seconds and by then the action works — so the rare early tap must
              // say what actually happened rather than accuse the user of lacking rights.
              messageText =
                t("PIN_SAVE_MODERATION_PENDING") ??
                "This message is still being checked. Try again in a moment.";
            } else if (isPermissionError(error)) {
              messageText = t("PIN_NOT_ALLOWED") ?? "You don't have permission to pin messages here.";
            } else if (isFeatureOffError(error)) {
              messageText = t("PIN_SAVE_FEATURE_OFF") ?? "This feature isn't available for this app.";
            } else if (isCapError(error)) {
              // The cap is server-owned. Interpolate it ONLY when the payload
              // actually carries it — the backend documents the caps as tenant
              // settings and never promises them on the error, so the no-count
              // copy is the expected path, not an edge case. Printing a guessed
              // "100" would be worse than printing no number at all.
              const isPin = action === "pin";
              // errorParams first, then app settings (SDK getters, ENG-37790). Never the
              // error prose — that regex is gone.
              const limit = await resolveCapLimit(error, isPin ? "pin" : "save");
              if (limit !== null) {
                const template = isPin
                  ? t("PIN_LIMIT_REACHED") ??
                    "You can only pin {limit} messages. Unpin one to pin another."
                  : t("SAVE_LIMIT_REACHED") ?? "You can save up to {limit} messages.";
                messageText = template.replace("{limit}", String(limit));
              } else {
                messageText = isPin
                  ? t("PIN_LIMIT_REACHED_NO_COUNT") ??
                  "You've reached your pinned messages limit. Unpin one to pin another."
                  : t("SAVE_LIMIT_REACHED_NO_COUNT") ??
                  "You've reached your limit for saved messages.";
              }
            } else {
              messageText = t("PIN_SAVE_GENERIC_ERROR") ?? "Something went wrong. Please try again.";
            }
            showToast(messageText);
            onError && onError(error);
          });
      };

      /**
       * Confirm the REMOVING half of each pair, run the adding half straight away.
       *
       * Cross-platform decision (Jitvar, 2026-08-04): unpin and unsave ask; pin and
       * save do not. The asymmetry is the point — pinning or saving is additive and
       * its own undo is one tap away, whereas unpinning discards something the user
       * (or a colleague, in the case of a conversation-wide pin) deliberately put
       * there, and nothing on screen offers it back.
       *
       * All four kits follow this, so do not make it a local preference.
       */
      const requestPinSaveAction = (
        message: CometChat.BaseMessage,
        action: "pin" | "unpin" | "save" | "unsave"
      ) => {
        setShowMessageOptions([]);
        bottomSheetRef.current?.togglePanel();
        if (pinSaveNeedsConfirm(action)) {
          setPinSaveConfirm({ message, action: action as "unpin" | "unsave" });
          return;
        }
        runPinSaveAction(message, action);
      };

      const createActionMessage = () => { };

      const updateMessageReceipt = (receipt: any) => {
        if (
          receipt?.getReceiverType() === ReceiverTypeConstants.group &&
          ![
            receipt.RECEIPT_TYPE.DELIVERED_TO_ALL_RECEIPT,
            receipt.RECEIPT_TYPE.READ_BY_ALL_RECEIPT,
          ].includes(receipt?.getReceiptType())
        ) {
          return;
        }
        // Use getter method for messageId (SDK receipt objects expose it via getMessageId())
        const receiptMessageId = typeof receipt.getMessageId === 'function' ? receipt.getMessageId() : receipt["messageId"];
        const index = messagesContentListRef.current.findIndex(
          (msg) => {
            const msgId = typeof msg.getId === 'function' ? msg.getId() : msg["id"];
            return String(msgId) === String(receiptMessageId);
          }
        );

        if (index === -1) {
          // Offline: the receipt beat the ack of an own unsent row; apply it when the id lands.
          if (offlinePathUsedRef.current && messagesContentListRef.current.some((m) => isOfflineUnsent(m))) {
            heldReceiptsRef.current.hold(Number(receiptMessageId), receipt);
          }
          return;
        }

        // Clone-first approach: shallow copy the array, then clone only messages
        // whose receipt status actually changes. Unchanged items keep original references
        // so FlatList skips re-rendering them.
        const updatedList = [...messagesContentListRef.current];
        let hasChanges = false;

        for (let i = index; i < updatedList.length; i++) {
          const msg = updatedList[i];
          // Skip messages already marked as read — they're implicitly delivered too
          if (msg?.getReadAt?.()) continue;

          if (!Number.isNaN(Number(msg.getId()))) {
            const deliveredNeedsUpdate = receipt.getDeliveredAt() && !msg.getDeliveredAt?.();
            const readNeedsUpdate = receipt.getReadAt() && !msg.getReadAt?.();

            if (deliveredNeedsUpdate || readNeedsUpdate) {
              // Clone BEFORE mutating — never mutate objects React is holding
              const cloned = CommonUtils.clone(msg);
              if (deliveredNeedsUpdate) cloned.setDeliveredAt(receipt.getDeliveredAt());
              if (readNeedsUpdate) cloned.setReadAt(receipt.getReadAt());
              updatedList[i] = cloned;
              hasChanges = true;
            }
          }
        }

        // Only trigger re-render if at least one message was actually updated
        if (hasChanges) {
          messagesContentListRef.current = updatedList;
          onLoad && onLoad([...messagesContentListRef.current].reverse());
          setMessagesList(updatedList);
        }
      };

      const handlePannel = (item: any) => {
        if (
          item.alignment === ViewAlignment.messageListBottom &&
          user &&
          group &&
          CommonUtils.checkIdBelongsToThisComponent(item.id, user, group, parentMessageId || "")
        ) {
          if (item.child) setCustomListHeader(() => item.child);
          else setCustomListHeader(null);
        }
      };

      useEffect(() => {
        CometChatUIEventHandler.addUIListener(uiEventListenerShow, {
          showPanel: (item) => handlePannel(item),
          // ccMentionClick: (item) => {
          //     // console.log("item", item)
          // }
        });
        CometChatUIEventHandler.addUIListener(uiEventListenerHide, {
          hidePanel: (item) => handlePannel(item),
        });
        CometChatUIEventHandler.addUIListener(uiEventListener, {
          ccToggleBottomSheet: (item) => {
            bottomSheetRef.current?.togglePanel();
          },
        });
        CometChat.getLoggedinUser()
          .then(async (u: any) => {
            loggedInUser.current = u;
            if (isAgenticUser && !parentMessageId) {
              messageRequest.current = null;
              // Auto-load the last agent conversation if enabled
              if (loadLastAgentConversation && !_skipAgentAutoLoad) {
                try {
                  const lastMsgBuilder = new CometChat.MessagesRequestBuilder()
                    .setLimit(1)
                    .setCategories(ChatConfigurator.dataSource.getAllMessageCategories())
                    .setTypes(ChatConfigurator.dataSource.getAllMessageTypes())
                    .hideDeletedMessages(true)
                    .hideReplies(true)
        
                    
                  if (user) {
                    lastMsgBuilder.setUID(user.getUid());
                  }
                  if (group) {
                    lastMsgBuilder.setGUID(group.getGuid());
                  }
                  const lastMessages = await lastMsgBuilder.build().fetchPrevious();
                  if (lastMessages && lastMessages.length > 0) {
                    const lastMsg = lastMessages[0];
                    // Determine the conversation's parent message ID
                    const rawParentId = typeof lastMsg.getParentMessageId === 'function'
                      ? lastMsg.getParentMessageId()
                      : 0;
                    const lastParentId = rawParentId && Number(rawParentId) > 0
                      ? String(rawParentId)
                      : String(lastMsg.getId());
                    agenticParentMessageIdRef.current = lastParentId;
                    latestMessageRef.current = lastMsg;

                    // Build request to fetch messages for this conversation
                    let agentRequestBuilder = new CometChat.MessagesRequestBuilder()
                      .setLimit(30)
                      .setTags([]);
                    if (user) {
                      agentRequestBuilder = agentRequestBuilder.setUID(user.getUid());
                    }
                    if (group) {
                      agentRequestBuilder = agentRequestBuilder.setGUID(group.getGuid());
                    }
                    agentRequestBuilder = agentRequestBuilder.setParentMessageId(
                      parseInt(lastParentId)
                    );
                    agentRequestBuilder.hideReplies(false);
                    agentRequestBuilder.withParent(true);
                    agentRequestBuilder.setTypes(
                      ChatConfigurator.dataSource.getAllMessageTypes()
                    );
                    agentRequestBuilder.setCategories(
                      ChatConfigurator.dataSource.getAllMessageCategories()
                    );

                    messageRequest.current = agentRequestBuilder.build();
                    setListState("loading");
                    const msgs = await messageRequest.current.fetchPrevious();
                    if (msgs && msgs.length > 0) {
                      // Sort by ID descending (newest first for inverted list)
                      // Server returns parent (via withParent) at end, out of chronological order
                      const sorted = [...msgs].sort((a, b) => {
                        const aId = Number(typeof a.getId === 'function' ? a.getId() : 0);
                        const bId = Number(typeof b.getId === 'function' ? b.getId() : 0);
                        return bId - aId;
                      });
                      // Deduplicate (withParent may include parent twice)
                      const seenIds = new Set<number>();
                      const uniqueMsgs = sorted.filter((msg) => {
                        const msgId = Number(typeof msg.getId === 'function' ? msg.getId() : 0);
                        if (!msgId || seenIds.has(msgId)) return false;
                        seenIds.add(msgId);
                        return true;
                      });
                      if (msgs.length < 30) {
                        reachedFirstMessage.current = true;
                      }
                      messagesContentListRef.current = uniqueMsgs;
                      setMessagesList(uniqueMsgs);
                      onLoad && onLoad([...uniqueMsgs].reverse());
                      setListState("loaded");
                      // Announce the conversation now shown, as getPreviousMessages does for the
                      // first page of any chat. This path fetched on its own and never did, so the
                      // composer never learned it: its next question started a new conversation the
                      // list doesn't track, and later questions were filtered out (ENG-41058).
                      CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccActiveChatChanged, {
                        message: lastMsg,
                        user: user,
                        group: group,
                        theme: mergedTheme,
                        parentMessageId: parentMessageId,
                      });
                    } else {
                      setListState("loaded");
                      onEmpty && onEmpty();
                    }
                  } else {
                    // No previous conversation — show empty/greeting state
                    setListState("loaded");
                    onEmpty && onEmpty();
                  }
                } catch (e) {
                  console.log("Error auto-loading last agent conversation", e);
                  setListState("loaded");
                  onEmpty && onEmpty();
                }
              } else {
                // Clear skip flag if it was set
                _skipAgentAutoLoad = false;
              }
            } else {
              messageRequest.current = msgRequestBuilder.current?.build() || null;
            }
            if (!isAgenticUser || (isAgenticUser && parentMessageId)) {
              if (goToMessageId) {
                getMessagesAroundId(goToMessageId);
              } else if (startFromUnreadMessages && !(isAgenticUser && parentMessageId)) {


                try {
                  const key = conversationKey();
                  if (key) {
                    const conversation = await getConversationIfExists(key.id, key.type);
                    if (conversation && conversation.getUnreadMessageCount() > 0) {
                      setUnreadCount(conversation.getUnreadMessageCount());
                      const lastReadMessageId = conversation.getLastReadMessageId();
                      //if lastReadMessageId is 0, it means no messages have been read yet
                      if (lastReadMessageId && Number(lastReadMessageId) !== 0) {
                        // Validate that lastReadMessageId is not a thread reply.
                        // getLastReadMessageId() can return a thread reply's ID when the user
                        // read messages inside a thread. Using a thread reply as the anchor
                        // for getMessagesAroundId causes it to leak into the main message list.
                        if (!parentMessageId) {
                          try {
                            // Offline ON: two-phase, so a cached anchor validates offline.
                            const lastReadMsg: any = isOfflineOn()
                              ? await resolveTwoPhase<any>(
                                  (listener) => offlineSdk().getMessageDetails(Number(lastReadMessageId), listener),
                                  "Message"
                                )
                              : await CometChat.getMessageDetails(Number(lastReadMessageId));
                            const lastReadParentId = lastReadMsg?.getParentMessageId
                              ? lastReadMsg.getParentMessageId()
                              : (lastReadMsg as any)?.parentMessageId;
                            if (lastReadParentId) {
                              // Last read message is a thread reply — use its parent as anchor instead
                              getMessagesAroundId(String(lastReadParentId));
                            } else {
                              getMessagesAroundId(String(lastReadMessageId));
                            }
                          } catch (e) {
                            // If we can't validate, fall back to normal load
                            getPreviousMessages();
                          }
                        } else {
                          getMessagesAroundId(String(lastReadMessageId));
                        }
                      } else {
                        getPreviousMessages();
                      }
                    } else {
                      getPreviousMessages();
                    }
                  } else {
                    getPreviousMessages();
                  }
                } catch (e) {
                  console.log("Error while getting conversation", e);

                  getPreviousMessages();
                }
              } else {
                getPreviousMessages();
              }
              fetchLatestMessage();
            }
          })
          .catch((e: any) => {
            console.log("Error while getting loggedInUser");
            onError && onError(e);
            loggedInUser.current = null;
          });

        return () => {
          CometChatUIEventHandler.removeUIListener(uiEventListenerShow);
          CometChatUIEventHandler.removeUIListener(uiEventListenerHide);
          CometChatUIEventHandler.removeUIListener(uiEventListener);
          onBack && onBack();
        };
      }, []);


      const fetchLatestMessage = useCallback(() => {
        const messageRequestBuilder = new CometChat.MessagesRequestBuilder()
          .setLimit(1)
          .setMessageId(0);

        if (user) {
          messageRequestBuilder.setUID(user.getUid());
        }
        if (group) {
          messageRequestBuilder.setGUID(group.getGuid());
        }

        // Mirror the main list's population so latestMessageRef stays comparable to
        // the list head. The main list hides thread replies (hideReplies), while a
        // thread view scopes to its parent. Without this, latestMessageRef could be
        // set to a thread reply that never appears in the main list, which makes the
        // gap check in addToMessageList read a false "gap" on the next message.
        if (parentMessageId) {
          messageRequestBuilder.setParentMessageId(parseInt(parentMessageId)).hideReplies(false);
        } else {
          messageRequestBuilder.hideReplies(true);
        }
        // ENG-58774: and the list's filter, so a hidden notice is never taken for the list head.
        // With no filter the read stays unrestricted, as before.
        applyFilterToRequest(messageRequestBuilder, sweepFilterRef.current);

        messageRequestBuilder
          .build()
          .fetchPrevious()
          .then((messages) => {
            if (messages[0]) {
              latestMessageRef.current = messages[0];
            }
          });
      }, [user, group, parentMessageId]);

      // Callback to add stream message and register queue completion callback
      const createStreamMessage = useCallback(
        (userMessage: CometChat.BaseMessage) => {
          const runId = String(userMessage.getId());
          const streamMessage = new StreamMessage(
            user?.getUid() || group?.getGuid() || "",
            user ? CometChat.RECEIVER_TYPE.USER : CometChat.RECEIVER_TYPE.GROUP,
            CometChatUiKitConstants.streamMessageTypes.run_started,
            CometChatUiKitConstants.MessageCategoryConstants.stream
          );
          streamMessage.setId(Number(userMessage.getId()));
          if (user) {
            streamMessage.setSender(user);
          }
          streamMessage.setReceiver(loggedInUser.current as CometChat.User);
          streamMessage.setReceiverType(CometChat.RECEIVER_TYPE.USER);
          streamMessage.setSentAt(Math.floor(Date.now() / 1000));
          (streamMessage as any).targetMessageId = runId;
          (streamMessage as any).isStreamMessage = true;
          return streamMessage;
        },
        [user, group, addToMessageList, setMessagesList, onLoad]
      );

      const updateStreamMessageWithActualId = useCallback(
        (actualMessageId: string, runId: string) => {
          const updatedList = messagesContentListRef.current.map((msg) => {
            if ((msg as any).isStreamMessage === true && (msg as any).targetMessageId === runId) {
              const updatedStreamMessage = { ...msg };
              msg.setId(actualMessageId);
              msg.targetMessageId = String(actualMessageId);
              return msg;
            }
            return msg;
          });

          messagesContentListRef.current = updatedList;
          onLoad && onLoad([...messagesContentListRef.current].reverse());
          setMessagesList(updatedList);
        },
        [onLoad]
      );

      useEffect(() => {
        if (isAgenticUser) {
          agenticParentMessageIdRef.current = undefined;
        }
      }, [user?.getUid(), group?.getGuid(), isAgenticUser]);

      // D4: the SDK/UI listeners below are registered once per chat. They used to re-subscribe on
      // every unreadCount change (it was an effect dependency only so the handlers would see the
      // current count), and each re-subscribe was a window in which a connection or message event
      // could be missed. The handlers now reach the current render's functions through this ref,
      // so they read current state without the listeners churning.
      // (Assigned on every render further down, once every handler it names is declared.)
      const listenerHandlersRef = useRef<any>(null);

      useEffect(() => {
        //add listeners
        const newMessage = (...args: any[]) => listenerHandlersRef.current.newMessage(...args);
        const messageEdited = (...args: any[]) => listenerHandlersRef.current.messageEdited(...args);
        const updateMessageReceipt = (...args: any[]) =>
          listenerHandlersRef.current.updateMessageReceipt(...args);
        const updateMessageReaction = (...args: any[]) =>
          listenerHandlersRef.current.updateMessageReaction(...args);
        const getUpdatedPreviousMessages = () => listenerHandlersRef.current.getUpdatedPreviousMessages();
        const addToMessageList = (...args: any[]) => listenerHandlersRef.current.addToMessageList(...args);

        // Unsubscribers for the VoIP call events subscribed to further down; each hands back
        // its own, unlike the id-keyed Chat SDK listeners.
        const voipSubscriptions: Array<() => void> = [];

        // AI Assistant listener for agent chats
        if (isAgenticUser && user && (!parentMessageId || (parentMessageId && isAgenticUser))) {
          CometChat.addAIAssistantListener(streamListenerId, {
            onAIAssistantEventReceived: (message: CometChat.AIAssistantBaseEvent) => {
              if (
                message.getConversationId &&
                (!message.getConversationId()?.includes(user.getUid()) ||
                  !message.getConversationId()?.includes(loggedInUser.current?.getUid() ?? ""))
              ) {
                return;
              }

              if (message.getType() === CometChatUiKitConstants.streamMessageTypes.run_started) {
                const lastMessage = messagesContentListRef.current[0];
                updateStreamMessageWithActualId(message.getMessageId(), message.getRunId());
              }

              if (message.getType() === CometChatUiKitConstants.streamMessageTypes.run_finished) {
                const runId = String(message.getRunId?.() || message.getMessageId?.());

                setQueueCompletionCallback(
                  runId,
                  (aiAssistantMessage, aiToolResultMessage, aiToolArgumentMessage) => {
                    const replacement = aiAssistantMessage || aiToolResultMessage || aiToolArgumentMessage;
                    if (!replacement) return;

                    const replacementId = typeof (replacement as any)?.getId === 'function' ? (replacement as any).getId() : (replacement as any)?.id;
                    const replacementRunId = (replacement as any)?.data?.runId;

                    if (messagesContentListRef.current?.[0]?.isStreamMessage && messagesContentListRef.current?.[0]?.targetMessageId === runId) {
                      latestMessageRef.current = replacement;
                    }

                    const list = messagesContentListRef.current;
                    let updatedList: any[];

                    // Find indices in one pass
                    const existingIndex = list.findIndex((msg) => {
                      const msgId = typeof (msg as any)?.getId === 'function' ? (msg as any).getId() : (msg as any)?.id;
                      return msgId && String(msgId) === String(replacementId);
                    });

                    const streamIndex = existingIndex === -1 ? list.findIndex((msg) =>
                      (msg as any).isStreamMessage === true && (msg as any).targetMessageId === runId
                    ) : -1;

                    const matchingIndex = (existingIndex === -1 && streamIndex === -1) ? list.findIndex((msg) => {
                      const msgRunId = (msg as any)?.data?.runId;
                      return msgRunId && String(msgRunId) === String(replacementRunId);
                    }) : -1;

                    // Update list based on what we found
                    if (existingIndex !== -1) {
                      // Update existing message
                      updatedList = list.map((msg, idx) => idx === existingIndex ? replacement : msg);
                    } else if (streamIndex !== -1) {
                      // Replace stream message
                      updatedList = list.map((msg, idx) => idx === streamIndex ? replacement : msg);
                    } else if (matchingIndex !== -1) {
                      // Insert before matching message
                      updatedList = [...list];
                      updatedList.splice(matchingIndex, 0, replacement);
                    } else {
                      // Add at beginning
                      updatedList = [replacement, ...list];
                    }

                    messagesContentListRef.current = updatedList;
                    setMessagesList(updatedList);
                    onLoad && onLoad([...updatedList].reverse());
                  }
                );
                checkAndTriggerQueueCompletion(runId);
              }

              handleWebsocketMessage(message);
            },
          });
        }

        let reactionListeners = {
          onMessageReactionAdded: (reaction: CometChat.ReactionEvent) => {
            updateMessageReaction(reaction, true);
          },
          onMessageReactionRemoved: (reaction: CometChat.ReactionEvent) => {
            updateMessageReaction(reaction, false);
          },
        };

        CometChat.addGroupListener(
          groupListenerId,
          new CometChat.GroupListener({
            onGroupMemberScopeChanged: (message: any) => {
              newMessage(message);
            },
            onGroupMemberLeft: (message: any) => {
              newMessage(message);
            },
            onGroupMemberKicked: (message: any) => {
              newMessage(message);
            },
            onGroupMemberBanned: (message: any) => {
              newMessage(message);
            },
            onGroupMemberUnbanned: (message: any) => {
              newMessage(message);
            },
            onMemberAddedToGroup: (message: any) => {
              newMessage(message);
            },
            onGroupMemberJoined: (message: any) => {
              newMessage(message);
            },
          })
        );

        CometChatUIEventHandler.addMessageListener(messageEventListener, {
          // §3.2 — the bus is the only sync channel between surfaces, and subscribing to it
          // means writing the flag back onto the objects THIS list holds, not just
          // re-rendering. Without it a follow taken in the thread header leaves every bubble
          // in the list holding a stale object, and the next action sheet offers "Subscribe"
          // on a thread the user already follows.
          //
          // Keep this an INLINE arrow on this exact property: emitMessageEvent dispatches by
          // comparing the emitted name against the handler's inferred Function.name.
          ccThreadSubscriptionChanged: ({ parentMessageId: threadId, subscribed }: any) => {
            const target = Number(threadId);
            if (!target) return;
            messagesContentListRef.current.forEach((msg: any) => {
              if (getThreadIdFor(msg) === target) stampThreadSubscribed(msg, !!subscribed);
            });
          },
          // A pin or save made from the PINNED or SAVED panel reaches this list only through
          // the bus (ENG-38884). Those panels write to the server and update their own rows,
          // but the bubble behind them holds its own copy of the message — so unpinning from
          // the panel left the glyph sitting on a message that was no longer pinned, until
          // navigating away rebuilt the list from a fetch.
          //
          // messageEdited(..., pinSaveAuthoritative = true) is the same call this list makes
          // for its OWN pin/save writes: the response IS the answer, including the ABSENCE of
          // pinnedAt that means "no longer pinned". Re-applying an answer this list emitted
          // itself is harmless — it resolves to the identical object state.
          //
          // Inline arrows on these exact property names: emitMessageEvent dispatches by
          // comparing the emitted name against each handler's inferred Function.name.
          ccMessagePinned: ({ message }: any) => {
            if (message) messageEdited(message, false, true);
          },
          ccMessageUnpinned: ({ message }: any) => {
            if (message) messageEdited(message, false, true);
          },
          ccMessageSaved: ({ message }: any) => {
            if (message) messageEdited(message, false, true);
          },
          ccMessageUnsaved: ({ message }: any) => {
            if (message) messageEdited(message, false, true);
          },
          ccMessageSent: ({ message, status }: any) => {
            if (status == MessageStatusConstants.inprogress) {
              newMessage(message, false);
            }

            if (status == MessageStatusConstants.success) {
              // Cases 2 and 4 — any message you send subscribes you to its thread server-side,
              // and your OWN sends never arrive on a listener. The send response omits the
              // flag, so this stamp is what makes the sender's own screen agree with the
              // server.
              //
              // ORDER MATTERS, and getting it wrong is silent. messageEdited() is what swaps
              // the optimistic bubble (keyed by muid, no server id yet) for the real message.
              // Until that has run, the list entry's id is not the thread id, so the
              // ccThreadSubscriptionChanged write-back has nothing to match on and the stamp
              // lands only on the response object — which the list then discards. Stamp AFTER
              // the swap, when the entry the surfaces actually read carries its server id.
              messageEdited(message, true);
              applySentMessage(message);
              if (
                isAgenticUser &&
                agenticParentMessageIdRef.current === undefined &&
                messagesContentListRef.current.length !== 0 &&
                message.getType() === MessageTypeConstants.text &&
                message.getCategory() === MessageCategoryConstants.message
              ) {
                agenticParentMessageIdRef.current = String(message.getId());
              } else if (
                isAgenticUser &&
                !parentMessageId &&
                agenticParentMessageIdRef.current !== undefined &&
                !(Number(message.getParentMessageId?.()) > 0) &&
                message.getType() === MessageTypeConstants.text &&
                message.getCategory() === MessageCategoryConstants.message
              ) {
                // A question sent with no parent starts a NEW agent conversation on the server
                // (for example one sent before this list announced the conversation it loaded).
                // Follow it, or its reply and every later question in it are filtered out of
                // the list until a reload (ENG-41058).
                agenticParentMessageIdRef.current = String(message.getId());
              }
              if (isAgenticUser && agenticParentMessageIdRef.current !== undefined) {
                const streamMessage = createStreamMessage(message);
                addToMessageList(streamMessage);
              }
            }
            if (status == MessageStatusConstants.error) {
              messageEdited(message, true);
            }
          },
          ccMessageEdited: ({ message, status }: any) => {
            if (status == messageStatus.success) {
              // Case 5 — an edit that leaves me @mentioned subscribes me to that message's
              // thread. Hooked HERE and not inside messageEdited(): deletes and reaction
              // updates travel through that same helper and must not subscribe anybody.
              applyEditedMessage(message, loggedInUser.current?.getUid() ?? null);
              messageEdited(message, false);
            }
          },
          ccMessageDeleted: ({ message }: any) => {
            messageEdited(message, false);
          },
          ccMessageRead: ({ message }: any) => {
            if (!parentMessageId && message.parentMessageId) {
              // markParentMessageAsRead(message); //NOTE: uncomment this when want unread count in thread view
            }
          },
          onTextMessageReceived: (textMessage: any) => {
            if (isAgenticUser) {
              if (
                textMessage.getSender?.()?.getRole?.() === "@agentic" ||
                textMessage.getCategory?.() === MessageCategoryConstants.agentic ||
                textMessage.getCategory?.() ===
                CometChatUiKitConstants.MessageCategoryConstants.stream
              ) {
                newMessage(textMessage);
              }
            } else {
              newMessage(textMessage);
            }
            if (showSmartReplies && textMessage.getSender?.()?.getUid() !== loggedInUser.current?.getUid()) {
              latestReceivedMessageRef.current = textMessage;
              // keys CometChatSmartReplies below so back-to-back messages force a refetch
              setSmartRepliesKey(String(textMessage.getId?.() ?? Date.now()));
              setShowSmartRepliesView(true);
            }
          },
          onMediaMessageReceived: (mediaMessage: any) => {
            if (isAgenticUser) {
              if (
                mediaMessage.getSender?.()?.getRole?.() === "@agentic" ||
                mediaMessage.getCategory?.() === MessageCategoryConstants.agentic ||
                mediaMessage.getCategory?.() ===
                CometChatUiKitConstants.MessageCategoryConstants.stream
              ) {
                newMessage(mediaMessage);
              }
            } else {
              newMessage(mediaMessage);
            }
          },
          onCustomMessageReceived: (customMessage: any) => {
            if (isAgenticUser) {
              if (
                customMessage.getSender?.()?.getRole?.() === "@agentic" ||
                customMessage.getCategory?.() === MessageCategoryConstants.agentic ||
                customMessage.getCategory?.() ===
                CometChatUiKitConstants.MessageCategoryConstants.stream
              ) {
                newMessage(customMessage);
              }
            } else {
              newMessage(customMessage);
            }
          },
          onMessagesDelivered: (messageReceipt: any) => {
            updateMessageReceipt(messageReceipt);
          },
          onMessagesRead: (messageReceipt: any) => {
            updateMessageReceipt(messageReceipt);
          },
          
          onMessageDeleted: (deletedMessage: any) => {
            // If the deleted message was unread, decrement the unread count. Not for a message the
            // list's filter hides: it never added to the count (ENG-58774).
            if (
              !deletedMessage.getReadAt?.() &&
              deletedMessage.getSender()?.getUid() !== loggedInUser.current?.getUid() &&
              isAcceptedByFilter(sweepFilterRef.current, deletedMessage)
            ) {
              setUnreadCount(prev => Math.max(0, prev - 1));
            }
            messageEdited(deletedMessage);
          },
          onMessageEdited: (editedMessage: any) => {
            // Case 5b — somebody else edited their message and I am now mentioned in it.
            applyEditedMessage(editedMessage, loggedInUser.current?.getUid() ?? null);
            messageEdited(editedMessage);
          },
          // Pin & Save realtime (§6.6). Each event carries the full updated message,
          // so the same list-replace the edit path uses is all that is needed —
          // the meta-row indicator re-renders off the new object.
          //
          // LIVE for GROUPS as of 2026-08-10. A note from the backend team
          // (ENG-37690, 2026-07-29) said realtime was not wired up; that went stale
          // and these handlers sat marked "inert" while three separate bugs kept the
          // event from arriving — the SDK routed the frame to the wrong parser,
          // matched the wrong action names, and emitMessageEvent had no case for
          // these four names so the emit fell through to nothing.
          //
          // NOTE (1 Sep): 1-1 conversations DO emit these frames. This comment used to say they
          // did not, and that the DM's other participant only learned of a pin on their next
          // fetch. Confirmed at the handler, not inferred from the UI: with a real iOS pinner
          // and a real Android observer sitting in the DM, logcat caught
          //   onMessagePinned   … receiverType='user'
          //   onMessageUnpinned … receiverType='user'
          // so these four handlers are live for 1-1s, not just groups. The DM half of
          // e2e/cross/pin.e2e.js (E2E_CONV=dm) asserts it and goes red if it ever reverts.
          // runPinSaveAction keeps
          // applying the response body directly, which is what makes the ACTING
          // device correct either way.
          //
          // These are read-only with respect to unread state (§7.7): no markAsRead,
          // no receipts, no unread-count change, which is why they deliberately do
          // NOT go through the onMessageDeleted-style branch that decrements counts.
          onMessagePinned: (message: any) => {
            messageEdited(message, false, true);
          },
          onMessageUnpinned: (message: any) => {
            messageEdited(message, false, true);
          },
          onMessageSaved: (message: any) => {
            messageEdited(message, false, true);
          },
          onMessageUnsaved: (message: any) => {
            messageEdited(message, false, true);
          },
          onMessageModerated: (moderatedMessage: any) => {
            if (isAgenticUser) return;
            // A moderation verdict can arrive BEFORE the optimistic message has reconciled to its
            // server id — common when sending 3+ images at once, where the last sends are still
            // keyed by muid in the list. messageEdited() matches by id XOR muid, so when the id
            // isn't present in the list yet, fall back to muid matching (the event carries the
            // muid and the optimistic bubble has it). Otherwise the block silently misses that
            // bubble until a refetch (navigate away + back).
            const mid = moderatedMessage?.getId?.() ?? (moderatedMessage as any)?.id;
            const foundById = mid != null && messagesContentListRef.current.some((m: any) => m?.getId?.() == mid);
            messageEdited(moderatedMessage, !foundById && !!(moderatedMessage as any)?.muid);
          },
          onFormMessageReceived: (formMessage: any) => {
            newMessage(formMessage);
          },
          onCardMessageReceived: (cardMessage: any) => {
            if (isAgenticUser) {
              if (
                cardMessage.getSender?.()?.getRole?.() === "@agentic" ||
                cardMessage.getCategory?.() === MessageCategoryConstants.agentic ||
                cardMessage.getCategory?.() ===
                CometChatUiKitConstants.MessageCategoryConstants.stream
              ) {
                newMessage(cardMessage);
              }
            } else {
              newMessage(cardMessage);
            }
          },
          onSchedulerMessageReceived: (schedulerMessage: any) => {
            newMessage(schedulerMessage);
          },
          onCustomInteractiveMessageReceived: (customInteractiveMessage: any) => {
            newMessage(customInteractiveMessage);
          },
          onInteractionGoalCompleted: (interactionReceipt: CometChat.InteractionReceipt) => {
            //todo show unsupported bubble
          },
          onAIAssistantMessageReceived: (aiAssistantMessage: CometChat.AIAssistantMessage) => {
            const assistantData = typeof aiAssistantMessage.getAssistantMessageData === 'function' ? aiAssistantMessage.getAssistantMessageData() : null;
            const runIdFromData = assistantData && typeof assistantData.getRunId === 'function' ? assistantData.getRunId() : null;
            const runIdFromId = typeof aiAssistantMessage.getId === 'function' ? aiAssistantMessage.getId() : (aiAssistantMessage as any)?.id;
            const runId = runIdFromData || runIdFromId;
            const parentMsgId = typeof aiAssistantMessage.getParentMessageId === 'function' ? aiAssistantMessage.getParentMessageId() : (aiAssistantMessage as any)?.parentMessageId;

            if (
              parentMessageId &&
              String(parentMessageId) !== String(parentMsgId)
            ) {
              return;
            }
            // Group agent reply belongs ONLY to its own group conversation. In a 1:1
            // agent chat `group` is undefined, and a different group won't match the
            // guid — so the reply can never leak outside its own group list.
            if (
              aiAssistantMessage.getReceiverType?.() === ReceiverTypeConstants.group
            ) {
              if (group && aiAssistantMessage.getReceiverId?.() === group.getGuid()) {
                newMessage(aiAssistantMessage);
              }
              return;
            }
            // 1:1 agent reply belongs ONLY to the matching 1:1 agent conversation — its
            // sender is the agent represented by `user`. Anything else (a group list, or
            // a different agent's chat) ignores it so it can't leak across conversations.
            if (
              !user ||
              aiAssistantMessage.getSender?.()?.getUid?.() !== user.getUid()
            ) {
              return;
            }
            if (runId) {
              storeAIAssistantMessage(String(runId), aiAssistantMessage);
            }
          },
          ...reactionListeners,
          onMessagesDeliveredToAll: (messageReceipt: CometChat.MessageReceipt) => {
            updateMessageReceipt(messageReceipt);
          },
          onMessagesReadByAll: (messageReceipt: CometChat.MessageReceipt) => {
            updateMessageReceipt(messageReceipt);
          },
        });
        CometChatUIEventHandler.addGroupListener(groupEventListener, {
          ccGroupMemberUnBanned: ({ message }: any) => {
            message["action"] = "unbanned";
            newMessage(message, false);
          },
          ccGroupMemberBanned: ({ message }: any) => {
            message["action"] = "banned";
            newMessage(message, false);
          },
          ccGroupMemberAdded: (event: any) => {
            groupMemberAddedRows(event, loggedInUser.current?.getName()).forEach((row) =>
              newMessage(row, false)
            );
          },
          ccGroupMemberKicked: ({ message }: any) => {
            message["action"] = "kicked";
            newMessage(message, false);
          },
          ccGroupMemberScopeChanged: ({
            action,
            updatedUser,
            scopeChangedTo,
            scopeChangedFrom,
            group,
          }: any) => {
            action["action"] = "scopeChanged";
            action["newScope"] = scopeChangedTo;
            action["oldScope"] = scopeChangedFrom;
            newMessage(action, false);
          },
          ccOwnershipChanged: ({ group, message }: any) => {
            // newMessage(message, false); removed after discussion.
          },
        });

        // This replaces the Chat SDK `CallListener` whose four handlers all did the same
        // thing: insert the `CometChat.Call` off the event into this list as a message. Only
        // the REMOTE side was unique to it — the local user's own calls already reach this
        // list through the `ccCallInitiated` / `ccOutgoingCall` / `ccCallAccepted` /
        // `ccCallRejected` / `ccCallEnded` UI events subscribed to just below, which are
        // untouched — so what is subscribed to here is a call ringing on this device, and that
        // call ending.
        //
        // A VoIP event carries a flat `PNCallInfo`, not a `CometChat.Call`; the shared helper
        // hydrates it into one, because `newMessage` reads a message's sender, parent id and
        // category to decide whether and where it belongs.
        if (PushPackage.isVoipPackageInstalled) {
          const voip = PushPackage.CometChatVoipNotifications;
          try {
            // Replaces `onIncomingCallReceived`, keyboard dismissal included.
            voipSubscriptions.push(
              voip.onCallRinging((info: PNCallInfoLike) => {
                // Remembered so the end event below — which carries a session id, a reason and
                // at most the raw `callAction`, but no caller — can still be turned into a
                // call bubble.
                rememberCall(info);
                const call = buildCallFromPNCallInfo(info, {
                  loggedInUser: loggedInUser.current,
                });
                if (!call) return;
                Platform.OS === "ios" && Keyboard.dismiss();
                newMessage(call);
              })
            );

            // Replaces `onIncomingCallCancelled`, and covers rather more: this fires for a
            // ringing call cancelled, declined, ended or rung out, so the bubble carries the
            // right call status in each case rather than only on a cancel.
            voipSubscriptions.push(
              voip.onCallEnded((event: PNCallLifecycleEventLike) => {
                const info = recallCall(event?.sessionId);
                if (!info) return;
                const call = buildCallFromPNCallInfo(info, {
                  loggedInUser: loggedInUser.current,
                  status: callStatusFromEndEvent(event),
                });
                if (call) newMessage(call);
              })
            );
          } catch (e) {
            // A voip package without these events. The list then does not insert a bubble for
            // a remote call, which is what it did before the VoIP packages existed.
            console.log("[CometChatMessageList] could not subscribe to the VoIP call events", e);
          }
        }

        CometChatUIEventHandler.addCallListener(callEventListener, {
          ccCallInitiated: ({ call }: any) => {
            if (
              call["type"] == CallTypeConstants.audio ||
              call["type"] == CallTypeConstants.video
            ) {
              newMessage(call);
            }
          },
          ccOutgoingCall: ({ call }: any) => {
            if (
              call["type"] == CallTypeConstants.audio ||
              call["type"] == CallTypeConstants.video
            ) {
              newMessage(call);
            }
          },
          ccCallAccepted: ({ call }: any) => {
            if (
              call["type"] == CallTypeConstants.audio ||
              call["type"] == CallTypeConstants.video
            ) {
              newMessage(call);
            }
          },
          ccCallRejected: ({ call }: any) => {
            if (
              call["type"] == CallTypeConstants.audio ||
              call["type"] == CallTypeConstants.video
            ) {
              newMessage(call);
            }
          },
          ccCallEnded: ({ call }: any) => {
            if (
              call["type"] == CallTypeConstants.audio ||
              call["type"] == CallTypeConstants.video
            ) {
              newMessage(call);
            }
          },
          ccShowOngoingCall: (CometChatOngoingComponent) => {
            //show ongoing call
            setOngoingCallView(CometChatOngoingComponent?.child);
          },
        });
        CometChat.addConnectionListener(
          connectionListenerId,
          new CometChat.ConnectionListener({
            onConnected: () => {
              streamOnConnected();
              // Offline ON: no kit message fetch on reconnect; the SDK's sweep delivers what was
              // missed (UIK-SYNC-01). OFF: today's catch-up, unchanged.
              if (isOfflineOn()) return;
              // Kill switch: offline turned off with un-acked rows shown → failed (direct) + notice.
              listenerHandlersRef.current.failStrandedOfflineSends();
              if (lastID.current && !isAgenticUser) {
                getUpdatedPreviousMessages();
              }
            },
            inConnecting: () => { },
            onDisconnected: () => {
              streamOnDisconnected();
              const currentMessages = messagesContentListRef.current;
              if (currentMessages.length > 0 && !currentMessages[0].id) {
                for (let i = 0; i < currentMessages.length; i++) {
                  if (currentMessages[i].id) {
                    lastID.current = currentMessages[i].id;
                    break;
                  }
                }
              } else if (currentMessages.length > 0) {
                lastID.current = currentMessages[0].id;
              }
            },
          })
        );

        return () => {
          // clean up code like removing listeners
          CometChatUIEventHandler.removeMessageListener(messageEventListener);
          CometChatUIEventHandler.removeGroupListener(groupEventListener);
          CometChatUIEventHandler.removeCallListener(callEventListener);

          CometChat.removeGroupListener(groupListenerId);
          // Leaving these attached would leak one per mount, and a stale handler would insert
          // a call bubble into a list that is no longer on screen.
          voipSubscriptions.forEach((off) => {
            try {
              off();
            } catch (e) {
              // already gone
            }
          });
          CometChat.removeConnectionListener(connectionListenerId);
          if (isAgenticUser) {
            CometChat.removeAIAssistantListener(streamListenerId);
            if (streamSubscriptionRef.current) {
              streamSubscriptionRef.current.unsubscribe();
            }
          }
        };
      }, [user, group, isAgenticUser]);

      useEffect(() => {
        if (aiAssistantTools) {
          setAIAssistantTools(aiAssistantTools);
        }
      }, [aiAssistantTools]);

      // Initialize streaming configuration and subscribe to streaming state
      useEffect(() => {
        setStreamSpeed(streamingSpeed);
        return () => streamSubscriptionRef.current?.unsubscribe();
      }, [streamingSpeed]);

      useEffect(() => {
        prevMessagesLength.current =
          messagesLength.current || messagesContentListRef.current.length;
        messagesLength.current = messagesContentListRef.current.length;
      }, [messagesContentListRef.current]);

      useEffect(() => {
        if (selectedEmoji) {
          Keyboard.dismiss();
          setShowReactionList(true);
        }
      }, [selectedEmoji]);

      useImperativeHandle(ref, () => {
        return {
          addMessage: newMessage,
          updateMessage: messageEdited,
          removeMessage,
          deleteMessage,
          scrollToBottom,
          /// todo: not handeled yet
          createActionMessage,
          updateMessageReceipt,
        };
      });

      const getMessageById = (messageId: string): CometChat.BaseMessage => {
        // Read from the live ref so reactions resolve against the current list.
        const message = messagesContentListRef.current.find(
          (message) => message.getId() === messageId
        );
        return message;
      };

      function isReactionOfThisList(receipt: CometChat.ReactionEvent) {
        const receiverId = receipt?.getReceiverId();
        const receiverType = receipt?.getReceiverType();
        const reactedById = receipt?.getReaction()?.getReactedBy()?.getUid();
        const reactionMessageId = receipt?.getReaction()?.getMessageId();

        // If the reacted message is rendered in this list, the reaction belongs here.
        if (reactionMessageId != null) {
          const exists = messagesContentListRef.current.some(
            (msg) => String(msg.getId?.() ?? msg.id) === String(reactionMessageId)
          );
          if (exists) return true;
        }

        const reactionParentId = receipt?.getParentMessageId();

        // Thread list: message not loaded yet, accept only if it belongs to this thread.
        if (parentMessageId) {
          return (
            Boolean(reactionParentId) &&
            String(reactionParentId) === String(parentMessageId)
          );
        }

        // Main list: reject reactions that belong to a thread.
        if (reactionParentId) {
          return false;
        }

        if (user) {
          if (
            receiverType === ReceiverTypeConstants.user &&
            (receiverId === user.getUid() || reactedById === user.getUid())
          ) {
            return true;
          }
        } else if (group) {
          if (receiverType === ReceiverTypeConstants.group && receiverId === group.getGuid()) {
            return true;
          }
        }
        return false;
      }

      const updateMessageReaction = (message: CometChat.ReactionEvent, isAdded: boolean): void => {
        let _isReactionOfThisList = isReactionOfThisList(message);
        if (!_isReactionOfThisList) return;

        const messageId = message?.getReaction()?.getMessageId();
        const messageObject = getMessageById(messageId);
        if (!messageObject) return;

        let action: any;
        if (isAdded) {
          action = CometChat.REACTION_ACTION.REACTION_ADDED;
        } else {
          action = CometChat.REACTION_ACTION.REACTION_REMOVED;
        }
        const modifiedMessage = CometChat.CometChatHelper.updateMessageWithReactionInfo(
          messageObject,
          message.getReaction(),
          action
        );
        if (modifiedMessage instanceof CometChat.CometChatException) {
          onError && onError(modifiedMessage);
          return;
        }
        messageEdited(modifiedMessage, false);
      };

      // D4: the current render's handlers, for the once-per-chat listeners registered above.
      listenerHandlersRef.current = {
        newMessage,
        messageEdited,
        updateMessageReceipt,
        updateMessageReaction,
        getUpdatedPreviousMessages,
        addToMessageList,
        failStrandedOfflineSends,
      };

      const getCurrentBubbleStyle = useCallback(
        (item: CometChat.BaseMessage): BubbleStyles => {
          const type = (() => {
            if (item.getDeletedAt()) {
              return MessageTypeConstants.messageDeleted;
            }
            if (item.getType() === MessageTypeConstants.text) {
              let linkData = getExtensionData(item, ExtensionConstants.linkPreview);
              // Same choice as the bubble: no card (e.g. every address is in code) → text style.
              if (selectLinkPreview(linkData?.links, (item as CometChat.TextMessage).getText())) {
                return ExtensionConstants.linkPreview;
              }
            }
            return item.getType();
          })();

          if (item.getSender()?.getUid() != loggedInUser.current?.getUid()) {
            // Agent (assistant) replies use the normal incoming bubble — which has a
            // background container and no negative top margin — so the reply is visually
            // contained like other messages. Applies to both group and 1:1 AI chat.
            if (type === MessageTypeConstants.assistant) {
              return mergedTheme.messageListStyles.incomingMessageBubbleStyles as BubbleStyles;
            }
            return (
              overridenBubbleStyles.get(type)?.incoming ??
              mergedTheme.messageListStyles.incomingMessageBubbleStyles
            );
          }

          return (
            overridenBubbleStyles.get(type)?.outgoing ??
            mergedTheme.messageListStyles.outgoingMessageBubbleStyles
          );
        },
        [mergedTheme, overridenBubbleStyles]
      );

      // functions returning view
      const getLeadingView = useCallback((item: CometChat.BaseMessage, currentIndex?: number): JSX.Element | undefined => {
        let _style = getCurrentBubbleStyle(item);

        if (
          [MessageCategoryConstants.action, MessageCategoryConstants.call].includes(
            item.getCategory()
          )
        ) {
          return undefined;
        }
        const isIncomingMessage = item.getSender()?.getUid() !== loggedInUser.current?.getUid();
        const shouldShowAvatar =
          avatarVisibility &&
          (alignment === "leftAligned" ||
            (isIncomingMessage && !user) ||
            (isAgenticUser && isIncomingMessage));

        if (shouldShowAvatar) {
          // §8.3a — within a batch, show the avatar only on the FIRST (top/oldest) member.
          // The list is inverted (index 0 = newest), so the older neighbour is at index+1.
          // For the rest of the batch, render a same-width spacer so the stack stays aligned.
          const list = messagesContentListRef.current || [];
          const older = typeof currentIndex === "number" ? list[currentIndex + 1] : undefined;
          const newer = typeof currentIndex === "number" ? list[currentIndex - 1] : undefined;
          const isBatchMember =
            getMessageBatchId(item) != null &&
            (isSameBatchGroup(item, older) || isSameBatchGroup(item, newer));
          const isBatchFirst = !isSameBatchGroup(item, older);
          if (isBatchMember && !isBatchFirst) {
            const avatarWidth = (_style?.avatarStyle?.containerStyle?.width as number) ?? 32;
            return <View style={{ width: avatarWidth }} />;
          }
          return (
            <CometChatAvatar
              image={
                item?.getSender()?.getAvatar && item?.getSender()?.getAvatar()
                  ? { uri: item.getSender()?.getAvatar() }
                  : undefined
              }
              name={
                item?.getSender()?.getName && item?.getSender()?.getName()
                  ? item?.getSender()?.getName()
                  : ""
              }
              style={_style.avatarStyle}
            />
          );
        }
        return undefined;
      }, []);

      const getHeaderView = useCallback(
        (item: CometChat.BaseMessage | any, currentIndex?: number): JSX.Element | undefined => {
          const _style = getCurrentBubbleStyle(item);
          // §8.3a — within a batch, the sender name shows only on the first (top/oldest) member.
          const _list = messagesContentListRef.current || [];
          const _older = typeof currentIndex === "number" ? _list[currentIndex + 1] : undefined;
          const _newer = typeof currentIndex === "number" ? _list[currentIndex - 1] : undefined;
          const _isBatchMember =
            getMessageBatchId(item) != null &&
            (isSameBatchGroup(item, _older) || isSameBatchGroup(item, _newer));
          if (_isBatchMember && isSameBatchGroup(item, _older)) {
            // not the first of the batch → suppress the duplicate sender name
            return undefined;
          }
          if (
            (alignment === "leftAligned" ||
              (item.getSender()?.getUid() != loggedInUser.current?.getUid() && !user)) &&
            ![MessageCategoryConstants.action, MessageCategoryConstants.call].includes(
              item.getCategory()
            )
          ) {
            const senderName = stripBidiControls(item.getSender()?.getName()).trim();
            return (
              <View style={staticStyles.flexRow}>
                {Boolean(senderName) && (
                  <Text
                    style={_style.senderNameTextStyles}
                    numberOfLines={1}
                    ellipsizeMode={"tail"}
                  >
                    {senderName}
                  </Text>
                )}
              </View>
            );
          }
          return undefined;
        },
        []
      );

      const getStatusInfoView = useCallback(
        (
          item:
            | CometChat.TextMessage
            | CometChat.MediaMessage
            | CometChat.CustomMessage
            | CometChat.InteractiveMessage
            | CometChat.BaseMessage
            | any,
          bubbleAlignment: MessageBubbleAlignmentType,
          currentIndex?: number
        ): JSX.Element | undefined => {
          // Skip action category messages
          if ((item as CometChat.BaseMessage).getCategory() === MessageCategoryConstants.action)
            return undefined;

          // §8.3a — within a batch, the receipt+timestamp shows only on the LAST (bottom/newest)
          // member. List is inverted (index 0 = newest) → the newer neighbour is at index-1.
          // Hide the row on any batch member that still has a same-batch neighbour below it.
          // EXCEPTION (§12.1): a FAILED member must always show its own status so its error
          // (and any retry affordance) is never hidden by the group collapse.
          const _batchList = messagesContentListRef.current || [];
          const _newerNeighbour =
            typeof currentIndex === "number" ? _batchList[currentIndex - 1] : undefined;
          // A batch member with a same-batch neighbour BELOW it (newer) is not the last one — its
          // receipt/timestamp is normally collapsed onto the last member of the group.
          const _isCollapsibleBatchMember =
            getMessageBatchId(item) != null && isSameBatchGroup(item, _newerNeighbour);
          // EXCEPTION (§12.1): a FAILED or moderation-BLOCKED member must always show its own error
          // icon, so a blocked/failed first/middle attachment isn't left with NO indication. A
          // moderation block is NOT stamped as metadata.error, so check the moderation status here too.
          const _hasError =
            item?.getData?.()?.metaData?.error ||
            item?.getMetadata?.()?.error ||
            (item as any)?.error ||
            getModerationStatus(item) === "disapproved";
          // EXCEPTION: a PINNED or SAVED member must also render its own meta row. The §7 fan-out
          // splits one send into a message PER MEDIA KIND (3 images + a video => an images message
          // and a videos message), so pin/save apply to one of those messages — and a non-last one
          // collapsed to a spacer, leaving its indicator nowhere to draw (ENG-38184). Only the
          // indicator shows here: the timestamp and receipt still belong to the last member alone.
          const _hasPinSaveIndicator = isPinned(item) || isSaved(item);
          if (!_hasError && !_hasPinSaveIndicator && _isCollapsibleBatchMember) {
            // Non-last, non-failed batch member: the receipt/timestamp shows only on the LAST member,
            // but that row is what gives the bubble its bottom footprint. Returning `undefined` leaves
            // the content flush to the edge, so the rounded bottom corner doesn't render like the top.
            // Keep a small spacer so the bottom matches the top. Scoped to this branch — the default
            // (non-batch) bubble is untouched.
            return <View style={{ height: theme.spacing.spacing.s2 }} />;
          }

          let isOutgoingMessage = item.getSender()?.getUid() === loggedInUser.current?.getUid();
          let _style = getCurrentBubbleStyle(item);

          let messageState;
          const nextItemIsRead =
            messagesContentListRef.current[currentIndex! - 1] &&
            messagesContentListRef.current[currentIndex! - 1].getReadAt();
          const nextItemIsDelivered =
            messagesContentListRef.current[currentIndex! - 1] &&
            messagesContentListRef.current[currentIndex! - 1].getDeliveredAt();
          // Moderation status should override other receipt states for immediate error display
          const moderationStatus = getModerationStatus(item);

          // Check error metadata FIRST before sentAt/deliveredAt/readAt
          const hasErrorMetadata = item?.getData?.()?.metaData?.error;
          const hasErrorInMetadata = item?.getMetadata?.()?.error;
          const hasErrorProp = (item as any)?.error;
          // Offline rows show their state from the SDK (clock / failed), never a receipt.
          const offlineReceipt = offlineReceiptOf(item);
          if (offlineReceipt === "error") {
            messageState = MessageReceipt.ERROR;
          } else if (offlineReceipt === "wait") {
            messageState = MessageReceipt.WAIT;
          } else if (hasErrorMetadata || hasErrorInMetadata || hasErrorProp) {
            messageState = MessageReceipt.ERROR;
          } else if (item.getReadAt() || nextItemIsRead) messageState = MessageReceipt.READ;
          else if (item.getDeliveredAt() || nextItemIsDelivered)
            messageState = MessageReceipt.DELIVERED;
          else if (item.getSentAt()) messageState = MessageReceipt.SENT;
          else if (isOutgoingMessage) messageState = MessageReceipt.WAIT;
          else messageState = MessageReceipt.ERROR;

          // Moderation overrides
          if (moderationStatus === "disapproved") {
            messageState = MessageReceipt.ERROR;
          }
          // Determine if message has been edited. Text edits always qualify; media messages qualify
          // only when they carry a caption (that's the only thing you can edit on media) — the caption
          // guard also keeps async server edits like thumbnail generation from falsely tagging images.
          const editedType = (item as CometChat.BaseMessage).getType();
          const isEditedMedia =
            (editedType === MessageTypeConstants.image ||
              editedType === MessageTypeConstants.video ||
              editedType === MessageTypeConstants.audio ||
              editedType === MessageTypeConstants.file) &&
            !!(item as CometChat.MediaMessage).getCaption?.()?.trim();
          const isEdited =
            !!item.getEditedAt?.() &&
            (editedType === MessageTypeConstants.text || isEditedMedia);

          // A first/middle batch member that renders at all does so ONLY to show its own state
          // (an error icon, or a pin/save indicator) — the timestamp still belongs to the last
          // member of the group alone, so it is suppressed for every collapsed member.
          const shouldShowTimestamp =
            (isAgenticUser ? isOutgoingMessage : !hideTimestamp) && !_isCollapsibleBatchMember;
          return (
            <View>
              <View
                style={[
                  {
                    flexDirection: "row",
                    justifyContent: bubbleAlignment === "right" ? "flex-end" : "flex-start",
                    alignSelf: "flex-end",
                    alignItems: "center",
                  },
                  _style.dateReceiptContainerStyle,
                ]}
              >
                {isEdited && (
                  <Text
                    style={[
                      _style.dateStyles.textStyle,
                      {
                        textTransform: "none",
                      },
                    ]}
                  >
                    {t("EDITED")}
                  </Text>
                )}
                {/* Pin & Save indicators (§6.2). Same meta-row slot as "Edited",
                    before the timestamp. Icon-only — the design carries no
                    "pinned by X" text today — so each gets an accessibilityLabel
                    or a screen reader announces nothing at all (§6.8). Colour
                    comes from the date/timestamp token so the pair reads as one
                    piece of metadata rather than as an action. */}
                {(() => {
                  // Saved first, then pinned — the order in the design. Built as a list so the
                  // dots are DERIVED rather than hand-placed: one between every pair of glyphs
                  // and one before the time, which is what makes "🔖 • 📌 • 07:53 pm" fall out
                  // of the same code that produces "📌 • 4:56 pm".
                  const indicators: { key: string; icon: IconName; label: string }[] = [];
                  if (isSaved(item)) {
                    indicators.push({
                      key: "saved",
                      icon: "bookmark-fill",
                      label: t("SAVED") ?? "Saved",
                    });
                  }
                  if (isPinned(item)) {
                    indicators.push({
                      key: "pinned",
                      icon: "keep-fill",
                      label: t("PINNED") ?? "Pinned",
                    });
                  }
                  if (!indicators.length) return null;

                  // Decorative: the glyphs already announce "Saved" / "Pinned", so a screen
                  // reader must not also read "bullet" between them.
                  const dot = (key: string) => (
                    <Text
                      key={key}
                      accessibilityElementsHidden={true}
                      importantForAccessibility='no-hide-descendants'
                      style={[_style.dateStyles?.textStyle]}
                    >
                      {"•"}
                    </Text>
                  );

                  const nodes: JSX.Element[] = [];
                  indicators.forEach((indicator, index) => {
                    if (index > 0) nodes.push(dot(`sep-${indicator.key}`));
                    nodes.push(
                      <View
                        key={indicator.key}
                        accessible={true}
                        accessibilityLabel={indicator.label}
                      >
                        <Icon
                          name={indicator.icon}
                          color={_style.dateStyles?.textStyle?.color}
                          height={14}
                          width={14}
                        />
                      </View>
                    );
                  });
                  // Trailing dot only when a time actually follows it.
                  if (shouldShowTimestamp) nodes.push(dot("sep-time"));

                  return <>{nodes}</>;
                })()}
                {shouldShowTimestamp && (
                  <CometChatDate
                    timeStamp={
                      !hideTimestamp
                        ? (item.getDeletedAt() || item.getSentAt()) * 1000 ||
                        getSentAtTimestamp(item)
                        : undefined
                    }
                    pattern={"timeFormat"}
                    customDateString={datePattern && datePattern(item)}
                    style={_style.dateStyles}
                  />
                )}
                {receiptsVisibility &&
                  alignment !== "leftAligned" &&
                  isOutgoingMessage &&
                  !item.getDeletedAt?.() &&
                  // A collapsed member now renders when it is pinned/saved, but must not bring back
                  // the receipt the collapse exists to hide. Scoped to the non-error case so the
                  // failed-member branch below is untouched.
                  !(_isCollapsibleBatchMember && !_hasError) ? (
                  (() => {
                    const receiptEl = (
                      <CometChatReceipt
                        receipt={messageState}
                        style={{
                          deliveredIcon: _style.receiptStyles.deliveredIcon,
                          readIcon: _style.receiptStyles.readIcon,
                          sentIcon: _style.receiptStyles.sentIcon,
                          waitIcon: _style.receiptStyles.waitIcon,
                          errorIcon: _style.receiptStyles.errorIcon,
                          sentIconStyle: _style.receiptStyles.sentIconStyle,
                          readIconStyle: _style.receiptStyles.readIconStyle,
                          waitIconStyle: _style.receiptStyles.waitIconStyle,
                          errorIconStyle:
                            offlineReceipt === "error" && mergedTheme.messageListStyles?.offlineStyles?.failedIconStyle
                              ? { ..._style.receiptStyles.errorIconStyle, ...mergedTheme.messageListStyles.offlineStyles.failedIconStyle }
                              : _style.receiptStyles.errorIconStyle,
                          deliveredIconStyle: _style.receiptStyles.deliveredIconStyle,
                        }}
                      />
                    );
                    // Offline rows are announced, not shown by icon colour alone (UIK-A11Y-01).
                    if (offlineReceipt === "wait") {
                      return (
                        <View
                          style={staticStyles.receiptContainer}
                          accessible={true}
                          accessibilityLabel={t(OFFLINE_STRING_KEYS.notSentYet)}
                        >
                          {receiptEl}
                          <Text
                            testID="cc.message.status.not-sent-yet"
                            style={[
                              _style.dateStyles.textStyle,
                              { textTransform: "none", marginStart: 4 },
                              mergedTheme.messageListStyles?.offlineStyles?.notSentYetTextStyle,
                            ]}
                          >
                            {t(OFFLINE_STRING_KEYS.notSentYet)}
                          </Text>
                        </View>
                      );
                    }
                    // A first/middle failed/blocked batch member shows JUST the error icon (no
                    // timestamp, no Retry label) so the group collapse never hides the failure.
                    if (messageState === MessageReceipt.ERROR && _isCollapsibleBatchMember) {
                      return <View testID="batch-error-icon" style={staticStyles.receiptContainer}>{receiptEl}</View>;
                    }
                    // §12.1 — a failed send becomes a tappable "Retry" (re-sends this message).
                    // D1: only for a row the server never accepted and moderation did not reject;
                    // those keep the error icon with no Retry.
                    // Offline rows: every failed row offers Retry, whatever its reason (R162). Otherwise
                    // only a category the kit can re-send (text, media, custom): an interactive message
                    // has no resend path here, so it keeps the error icon with no Retry that does nothing.
                    return messageState === MessageReceipt.ERROR &&
                      isRetryableFailedRow(item, getModerationStatus(item)) &&
                      (offlineReceipt === null ? resendKindOf(item) !== null : canRetryUnsent(item)) ? (
                      <TouchableOpacity
                        style={[
                          staticStyles.receiptContainer,
                          staticStyles.receiptRow,
                          offlineReceipt === "error" ? mergedTheme.messageListStyles?.offlineStyles?.failedRowStyle : null,
                        ]}
                        onPress={() => onRetryPress(item)}
                        accessibilityRole="button"
                        accessibilityLabel={
                          offlineReceipt === "error"
                            ? t(OFFLINE_STRING_KEYS.notSentTapToRetry)
                            : t("RETRY") ?? "Retry"
                        }
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        {receiptEl}
                        <Text
                          style={[
                            _style.dateStyles.textStyle,
                            { textTransform: "none", marginStart: 4, color: mergedTheme.color.error },
                            offlineReceipt === "error" ? mergedTheme.messageListStyles?.offlineStyles?.retryTextStyle : null,
                          ]}
                        >
                          {offlineReceipt === "error" ? t(OFFLINE_STRING_KEYS.notSentTapToRetry) : t("RETRY") ?? "Retry"}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={staticStyles.receiptContainer}>{receiptEl}</View>
                    );
                  })()
                ) : null}
              </View>
            </View>
          );
        },
        [mergedTheme, isAgenticUser, hideTimestamp]
      );

      // §8.2 — batch-spanning viewer source: the union of image+video attachments
      // across all messages of this message's batch (in batchIndex order), plus the
      // offset where the queried message's own media begins. Null when not a real batch.
      const getBatchImageVideoItems = useCallback(
        (message: CometChat.MediaMessage): BatchMediaResult | null => {
          const batchId = getMessageBatchId(message);
          if (batchId == null) return null;
          const list = messagesContentListRef.current || [];
          const siblings = list.filter((m) => isSameBatchGroup(m, message));
          if (siblings.length <= 1) return null;
          const idxOf = (m: any) => {
            const bi = m?.getMetadata?.()?.batchIndex;
            return typeof bi === "number" ? bi : 0;
          };
          siblings.sort((a, b) => idxOf(a) - idxOf(b));
          const isVisual = (a: any) => {
            const mime = a?.getMimeType?.() ?? "";
            return mime.startsWith("image/") || mime.startsWith("video/");
          };
          const sameMsg = (a: any, b: any) => {
            const ai = a?.getId?.();
            const bi = b?.getId?.();
            if (ai && bi) return ai === bi;
            const am = a?.getMuid?.();
            const bm = b?.getMuid?.();
            return !!am && am === bm;
          };
          let items: CometChat.Attachment[] = [];
          let offsetForMessage = 0;
          for (const sib of siblings) {
            const media = ((sib as CometChat.MediaMessage).getAttachments?.() ?? []).filter(isVisual);
            if (sameMsg(sib, message)) offsetForMessage = items.length;
            items = items.concat(media);
          }
          if (items.length === 0) return null;
          return { items, offsetForMessage };
        },
        []
      );

      const batchMediaContextValue = useMemo(
        () => ({ getBatchImageVideoItems }),
        [getBatchImageVideoItems]
      );

      // §12.1 / D1 — retry a FAILED outgoing message (text, custom or media, e.g. one member of a
      // partial batch) that the server never accepted. Clears the error marks, then re-sends via
      // the canonical CometChatUIKit path which re-emits ccMessageSent inprogress→success/error;
      // this list reconciles by muid in place. Moderation-disapproved rows are never re-sent.
      const resendMediaMessage = useCallback((message: CometChat.BaseMessage) => {
        resendFailedMessage(
          message,
          {
            sendText: (m) => CometChatUIKit.sendTextMessage(m),
            sendMedia: (m) => CometChatUIKit.sendMediaMessage(m),
            sendCustom: (m) => CometChatUIKit.sendCustomMessage(m),
          },
          getModerationStatus(message)
        );
      }, []);

      const reactToMessage = (emoji: string, messageObj?: CometChat.BaseMessage) => {
        const originalMessage = messageObj || selectedMessage;
        const msgObj = CommonUtils.clone(originalMessage);

        if (!msgObj.getId() && originalMessage?.getId()) {
          msgObj.getId = () => originalMessage.getId();
        }

        // The untouched copy a failed write rolls back to (UIK-MUT-01). The optimistic update below
        // mutates msgObj's own reaction objects, so rolling back to msgObj left the change on screen.
        const rollbackMessage = CommonUtils.clone(msgObj);
        // Offline ON (gate read once): a failed write also shows today's error notice (ENG-41199).
        const offlineOn = isOfflineOn();
        const messageId = msgObj?.getId();
        const reactions = msgObj?.getReactions() || [];
        const emojiObject = reactions?.find((reaction: any) => {
          return reaction?.reaction == emoji;
        });

        if (emojiObject && emojiObject?.getReactedByMe()) {
          const updatedReactions: any[] = [];
          reactions.forEach((reaction: any) => {
            if (reaction?.getReaction() == emoji) {
              if (reaction?.getCount() === 1) {
                return;
              } else {
                reaction.setCount(reaction?.getCount() - 1);
                reaction.setReactedByMe(false);
                updatedReactions.push(reaction);
              }
            } else {
              updatedReactions.push(reaction);
            }
          });

          const newMessageObj = CommonUtils.clone(msgObj);
          newMessageObj.setReactions(updatedReactions);

          CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageEdited, {
            message: newMessageObj,
            status: messageStatus.success,
          });

          CometChat.removeReaction(messageId, emoji)
            .then((message: any) => { })
            .catch((error: any) => {
              CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageEdited, {
                message: rollbackMessage,
                status: messageStatus.success,
              });
              const errorText = offlineMutationErrorText(offlineOn, t);
              if (errorText) showToast(errorText);
            });
        } else {
          const updatedReactions: any[] = [];
          const reactionAvailable = reactions.find((reaction: any) => {
            return reaction?.getReaction() == emoji;
          });

          reactions.forEach((reaction: any) => {
            if (reaction?.getReaction() == emoji) {
              reaction.setCount(reaction?.getCount() + 1);
              reaction.setReactedByMe(true);
              updatedReactions.push(reaction);
            } else {
              updatedReactions.push(reaction);
            }
          });
          if (!reactionAvailable) {
            const react: CometChat.ReactionCount = new CometChat.ReactionCount(emoji, 1, true);
            updatedReactions.push(react);
          }

          const newMessageObj = CommonUtils.clone(msgObj);

          newMessageObj.setReactions(updatedReactions);

          CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageEdited, {
            message: newMessageObj,
            status: messageStatus.success,
          });

          CometChat.addReaction(messageId, emoji)
            .then((response: any) => { })
            .catch((error: any) => {
              CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageEdited, {
                message: rollbackMessage,
                status: messageStatus.success,
              });
              const errorText = offlineMutationErrorText(offlineOn, t);
              if (errorText) showToast(errorText);
            });
        }

        setShowMessageOptions([]);
      };

      const onReactionPress = useCallback(
        (reaction: CometChat.ReactionCount, messageObject: CometChat.BaseMessage) => {
          if (reaction.getReaction() == "All") {
            setSelectedMessage(messageObject);
            setSelectedEmoji(reaction.getReaction());
            return;
          }
          if (onReactionPressFromProp) {
            onReactionPressFromProp(reaction, messageObject);
            return;
          }
          reactToMessage(reaction.getReaction(), messageObject);
        },
        [onReactionPressFromProp]
      );

      const onReactionLongPress = useCallback(
        (reaction: CometChat.ReactionCount, messageObject: CometChat.BaseMessage) => {
          if (onReactionLongPressFromProp && reaction.getReaction() !== "All") {
            onReactionLongPressFromProp(reaction, messageObject);
            return;
          }
          setSelectedMessage(messageObject);
          setSelectedEmoji(reaction.getReaction());
        },
        [onReactionLongPressFromProp]
      );

      const getFooterView = useCallback(
        (messageObject: CometChat.BaseMessage, alignment: MessageBubbleAlignmentType) => {
          let hasReaction =
            messageObject?.getReactions &&
            messageObject?.getReactions() &&
            messageObject?.getReactions().length > 0;
          return hasReaction
            ? (params: { maxContentWidth?: number }) => {
              return (
                <CometChatReactions
                  messageObject={messageObject}
                  onReactionPress={onReactionPress}
                  onReactionLongPress={onReactionLongPress}
                  alignment={alignment}
                  style={getCurrentBubbleStyle(messageObject).reactionStyles}
                  maxContentWidth={params?.maxContentWidth}
                />
              );
            }
            : null;
        },
        [mergedTheme]
      );

      const getAlignment = useCallback(
        (item: CometChat.BaseMessage | any): MessageBubbleAlignmentType => {
          if (item && item.getCategory() == MessageCategoryConstants.action) return "center";
          if (
            alignment == "standard" &&
            (item.getSender()?.getUid() || item?.["sender"]?.["uid"]) ==
            loggedInUser.current?.getUid()
          )
            return "right";
          return "left";
        },
        []
      );

      const openMessageInfo = (message: any) => {
        infoObject.current = message;
        setMessageInfo(true);
        setShowMessageOptions([]);
      };

      const openReportDialog = (message: any) => {
        reportedMessageRef.current = message;
        // On iOS wait for BottomSheet modal dismiss animation to avoid flashing
        if (Platform.OS === "ios") {
          pendingReportRef.current = true;
        } else {
          setShowReportDialog(true);
        }
        setShowMessageOptions([]);
      };

      const openThreadView = (...params: any[]) => {
        if (onThreadRepliesPress) {
          onThreadRepliesPress(params[0], () => (
            <MessageView message={params[0]} isThreaded={true} showOptions={false} />
          ));
        }
        setShowMessageOptions([]);
        return onThreadRepliesPress;
      };

      const editMessage = (item: any) => {
        CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageEdited, {
          message: item,
          status: messageStatus.inprogress,
        });
        setShowMessageOptions([]);
      };

      const copyMessage = (item: any) => {
        // getPlainString resolves mention tokens but leaves the rich-text wire format alone.
        // copyMessageText puts clean plain text on the clipboard for every other app and keeps
        // the colour in a private representation our own composer restores on paste.
        ClipboardPasteHandler.copyMessageText(unescapeTypedMentionTokens(getPlainString(item["text"], item)), textFormatters);
        // Defer modal dismiss to next frame to avoid Fabric race condition
        // where unmounting the Modal while Clipboard is still accessing views
        // causes EXC_BAD_ACCESS (SIGSEGV) at null pointer in mount phase.
        requestAnimationFrame(() => {
          setShowMessageOptions([]);
        });
      };

      const getThreadView = useCallback(
        (item: CometChat.BaseMessage, alignment: MessageBubbleAlignmentType) => {
          let isThreaded = item.getReplyCount() > 0;

          let _style = getCurrentBubbleStyle(item);
          const moderationStatus = getModerationStatus(item);
          const isOutgoing = item.getSender()?.getUid() === loggedInUser.current?.getUid();
          if (isOutgoing && moderationStatus === "disapproved") {
            return undefined; // hide thread view if disapproved
          }
          return !isThreaded ? undefined : (
            <TouchableOpacity
              onPress={() => openThreadView(item, null)}
              style={_style.threadedMessageStyles?.containerStyle}
            >
              <Icon
                icon={_style.threadedMessageStyles?.icon}
                size={16}
                name='subdirectory-arrow-right-fill'
              />

              <Text
                style={_style.threadedMessageStyles?.indicatorTextStyle}
              >{pluralCountLabel(t, "REPLY_COUNT", item.getReplyCount(), language)}</Text>
              <CometChatBadge
                style={{
                  containerStyle: _style.threadedMessageStyles?.unreadCountStyle?.containerStyle,
                  textStyle: _style.threadedMessageStyles?.unreadCountStyle?.textStyle,
                }}
                count={item.getUnreadRepliesCount()}
              />
            </TouchableOpacity>
          );
        },
        [mergedTheme, t, language]
      );

      const privateMessage = (item: CometChat.BaseMessage) => {
        setShowMessageOptions([]);
        CometChat.getUser(item.getSender()?.getUid())
          .then((user: any) => {
            CometChatUIEventHandler.emitUIEvent("openChat", { user });
          })
          .catch((e: any) => {
            onError && onError(e);
          });
      };

      const shareMedia = async (messageObject: CometChat.MediaMessage | any) => {
        // Strip markdown/HTML from raw text BEFORE mention replacement,
        // because getPlainString can break HTML tags (e.g., </u> becomes /u>)
        let rawText = messageObject?.getData()["text"] || "";
        // The app's own token becomes UI Kit markup BEFORE stripping, the same order the pinned
        // panel uses. Without it a consumer's `(#e11d48)text()` reaches the share sheet verbatim.
        let strippedText = stripMarkdown(applyRawFormatters(rawText, textFormatters));
        // Tokens become names; typed token text (stored escaped) reads as typed.
        let textMessage = unescapeTypedMentionTokens(getPlainString(strippedText, messageObject));
        let fileUrl = messageObject.getData()["url"];
        // Offline ON: share the saved file, never re-fetch the URL (BEH-MEDIA-18). The saved file has
        // no extension, so it is named after the attachment.
        let localMediaName = "";
        if (messageObject["type"] !== "text" && fileUrl) {
          const attachment = messageObject?.getAttachment?.();
          const source = attachment ? mediaActionSource(attachment) : null;
          if (source?.kind === "unavailable") {
            setShowMessageOptions([]);
            notifyMediaUnavailable();
            return;
          }
          if (source?.kind === "local") {
            fileUrl = source.uri;
            localMediaName = attachment?.getName?.() ?? "";
          }
        }

        const getFileName = () => {
          if (!fileUrl) return "";
          if (localMediaName) return localMediaName;
          return fileUrl.substring(fileUrl.lastIndexOf("/") + 1, fileUrl.length).replace(" ", "_");
        };

        let shareObj = {
          message: textMessage,
          type: messageObject["type"],
          mediaName: getFileName(), // get File name
          fileUrl: fileUrl || "", // get File url
          mimeType:
            messageObject["type"] === "text"
              ? ""
              : (messageObject as CometChat.MediaMessage)?.getAttachment()?.getMimeType(), // get Mime Type
        };

        // Dismiss message options modal before presenting native share sheet
        // to prevent screen freeze when share sheet is dismissed on iOS (Fabric).
        // Use setTimeout with enough delay for the modal dismiss animation to complete.
        setShowMessageOptions([]);
        setTimeout(() => {
          NativeModules.FileManager.shareMessage(shareObj, (callback: any) => {
          });
        }, 600);
      };

      const openOptionsForMessage = useCallback(
        (item: CometChat.BaseMessage | any, template: CometChatMessageTemplate) => {
          let options = template?.options
            ? loggedInUser.current
              ? template.options(loggedInUser.current, item, mergedTheme, group)
              : []
            : [];
          if (hideFlagMessageOption) {
            options = options.filter((opt: any) => opt.id !== MessageOptionConstants.reportMessage);
          }
          if (hideMarkAsUnreadOption) {
            options = options.filter((opt: any) => opt.id !== MessageOptionConstants.markAsUnread);
          }
          let optionsWithPressHandling = options.map((option) => {
            if (!option.onPress)
              switch (option.id) {
                case MessageOptionConstants.messageInformation:
                  option.onPress = openMessageInfo.bind(this, item);
                  break;
                case MessageOptionConstants.replyMessage:
                  option.onPress = () => {
                    // Trigger swipe-to-reply functionality
                    CometChatMessageEvents.emit(CometChatMessageEvents.ccReplyToMessage, {
                      message: item,
                      status: messageStatus.inprogress,
                    });
                    setShowMessageOptions([]);
                  };
                  break;
                case MessageOptionConstants.reportMessage:
                  option.onPress = openReportDialog.bind(this, item);
                  break;
                case MessageOptionConstants.replyInThread:
                  option.onPress = openThreadView.bind(this, item);
                  break;
                case MessageOptionConstants.threadSubscription:
                  option.onPress = () => {
                    // The helper owns the debounce, the in-flight guard, the
                    // optimistic emit and the revert; we only report the failure.
                    // It resolves the thread id itself, so on a reply this acts on the
                    // parent thread rather than writing an unopenable /threads row.
                    toggleThreadSubscription(item).then(
                      (subscribed: boolean) => {
                        // Both transitions are confirmed. Unsubscribing is not sticky —
                        // say so rather than letting the user discover it when a reply
                        // drags them back in.
                        showToast(
                          t(
                            subscribed
                              ? "THREAD_SUBSCRIPTION_SUBSCRIBED_TOAST"
                              : "THREAD_SUBSCRIPTION_UNSUBSCRIBED_TOAST"
                          )
                        );
                      },
                      () => showToast(t("THREAD_SUBSCRIPTION_FAILED"))
                    );
                    setShowMessageOptions([]);
                  };
                  break;
                case MessageOptionConstants.deleteMessage:
                  option.onPress = () => {
                    deleteItem.current = item;
                    bottomSheetRef.current?.togglePanel();
                    Platform.OS === "android" && setShowDeleteModal(true);
                  };

                  break;
                case MessageOptionConstants.editMessage:
                  option.onPress = editMessage.bind(this, item);
                  break;
                case MessageOptionConstants.copyMessage:
                  option.onPress = copyMessage.bind(this, item);
                  break;
                case MessageOptionConstants.sendMessagePrivately:
                  option.onPress = privateMessage.bind(this, item);
                  break;
                // case MessageOptionConstants.forwardMessage:
                //     option.onPress = showForwardMessage.bind(this, item);
                //     break
                case MessageOptionConstants.shareMessage:
                  option.onPress = shareMedia.bind(this, item);
                  break;
                case MessageOptionConstants.markAsUnread:
                  option.onPress = markMessageAsUnread.bind(this, item);
                  break;
                case MessageOptionConstants.pinMessage:
                  option.onPress = () => requestPinSaveAction(item, "pin");
                  break;
                case MessageOptionConstants.unpinMessage:
                  option.onPress = () => requestPinSaveAction(item, "unpin");
                  break;
                case MessageOptionConstants.saveMessage:
                  option.onPress = () => requestPinSaveAction(item, "save");
                  break;
                case MessageOptionConstants.unsaveMessage:
                  option.onPress = () => requestPinSaveAction(item, "unsave");
                  break;
              }
            else {
              // If overriding `onPress`, make sure to pass `item` explicitly
              const customOnPress = option.onPress;
              option.onPress = () => {
                customOnPress(item);
                setShowMessageOptions([]);
              };
            }
            if (option.id === MessageOptionConstants.reactToMessage) {
              option.onPress = () => {
                if (option.CustomView) {
                  let view = option.CustomView(item);
                  setExtensionsComponent(() => view);
                }
              };
            }
            return option;
          });
          // Restrict options for disapproved outgoing messages (only delete + copy for text)
          const moderationStatus = getModerationStatus(item);
          const isOutgoing = item.getSender?.()?.getUid?.() === loggedInUser.current?.getUid?.();
          if (moderationStatus === "disapproved" && isOutgoing) {
            optionsWithPressHandling = optionsWithPressHandling.filter((opt) => {
              if (opt.id === MessageOptionConstants.deleteMessage) return true;
              if (
                opt.id === MessageOptionConstants.copyMessage &&
                (item.getType?.() === MessageTypeConstants.text || item?.getType === MessageTypeConstants.text)
              )
                return true;
              return false;
            });
          }
          setShowMessageOptions(optionsWithPressHandling);
        },
        [mergedTheme]
      );

      const MessageView = useCallback(
        (params: {
          message: CometChat.BaseMessage;
          showOptions?: boolean;
          isThreaded?: boolean;
          currentIndex?: number;
        }) => {
          const { message, showOptions = true, isThreaded = false, currentIndex } = params

          const hasTemplate = useMemo(() => {
            // Detect InteractiveMessage instances where Object.assign
            // (from mergeObjects during history fetch dedup) overwrote `category` and `type`
            let lookupCategory: string = message.getCategory();
            let lookupType: string = message.getType();
            if (lookupCategory === MessageCategoryConstants.card) {
              lookupType = MessageTypeConstants.card;
            }

            const hasInteractiveData =
              typeof (message as any).getInteractiveData === 'function' &&
              (message as any).getInteractiveData() != null;

            if (hasInteractiveData && lookupCategory !== MessageCategoryConstants.interactive) {
              lookupCategory = MessageCategoryConstants.interactive;
              const interactiveData = (message as any).getInteractiveData();
              if (interactiveData?.formFields) {
                lookupType = MessageTypeConstants.form;
              } else if (interactiveData?.scheduleElement || interactiveData?.timezoneCode) {
                lookupType = MessageTypeConstants.scheduler;
              } else if (interactiveData?.cardActions) {
                lookupType = MessageTypeConstants.card;
              }
              (message as any).category = lookupCategory;
              (message as any).type = lookupType;
            }

            const defaultTemplate = templatesMap.get(
              `${lookupCategory}_${lookupType}`
            );

            if (templates?.length > 0) {
              const customTemplate = templates.find(
                (template) =>
                  template.type === lookupType && template.category === lookupCategory
              );
              return customTemplate ?? defaultTemplate;
            }

            return defaultTemplate;
          }, [message, templatesMap, templates]);

          let bubbleAlignment: MessageBubbleAlignmentType = useMemo(() => {
            return getAlignment(message);
          }, [getAlignment]);

          const ContentView = useMemo(() => {
            return hasTemplate?.ContentView?.(message, bubbleAlignment);
          }, [hasTemplate, message, bubbleAlignment]);

          const HeaderView = useMemo(() => {
            return hasTemplate?.HeaderView
              ? hasTemplate?.HeaderView(message, bubbleAlignment)
              : !isThreaded
                ? getHeaderView(message, currentIndex)
                : undefined;
          }, [message, bubbleAlignment, hasTemplate, getHeaderView, currentIndex]);

          const FooterView = useMemo(() => {
            return hasTemplate?.FooterView
              ? hasTemplate?.FooterView(message, bubbleAlignment)
              : isThreaded
                ? undefined
                : getFooterView(message, bubbleAlignment);
          }, [hasTemplate, isThreaded, getFooterView, message, bubbleAlignment]);

          const ThreadedView = useMemo(() => {
            if (isAgenticUser) return undefined;
            return !isThreaded
              ? !message.getDeletedBy()
                ? getThreadView(message, bubbleAlignment)
                : undefined
              : undefined;
          }, [isThreaded, message, getThreadView, bubbleAlignment]);

          const LeadingView = useMemo(() => {
            if (hasTemplate?.LeadingView) {
              return hasTemplate.LeadingView(message, bubbleAlignment);
            }
            return !isThreaded ? getLeadingView(message, currentIndex) : undefined;
          }, [isThreaded, message, getLeadingView, hasTemplate, bubbleAlignment, currentIndex]);

          const BottomView = useMemo(() => {
            const moderationStatus = getModerationStatus(message);
            const isOutgoing = message?.getSender?.()?.getUid() === loggedInUser.current?.getUid();
            
            // Check for MIME type error (ERR_PERMISSION_DENIED)
            const hasErrorMetadata = message?.getData?.()?.metaData?.error;
            const hasErrorInMetadata = (message as any)?.getMetadata?.()?.error;
            if (isOutgoing && (hasErrorMetadata || hasErrorInMetadata) && !isAgenticUser) {
              return (
                <MimeErrorBottomView
                  moderationStyle={
                    mergedTheme.messageListStyles.outgoingMessageBubbleStyles.moderationStyle
                  }
                />
              );
            }

            if (effectiveHideModeration) {
              return hasTemplate?.BottomView && hasTemplate?.BottomView(message, bubbleAlignment);
            } else {
              if (isOutgoing && moderationStatus === "disapproved" && !isAgenticUser) {
                return (
                  <ModerationBottomView
                    status={moderationStatus}
                    moderationStyle={
                      mergedTheme.messageListStyles.outgoingMessageBubbleStyles.moderationStyle
                    }
                  />
                );
              }
              return hasTemplate?.BottomView && hasTemplate?.BottomView(message, bubbleAlignment);
            }
          }, [hasTemplate, message, bubbleAlignment, effectiveHideModeration]);

          const StatusInfoView = useMemo(() => {
            return hasTemplate?.StatusInfoView &&
              hasTemplate?.StatusInfoView(message, bubbleAlignment)
              ? hasTemplate?.StatusInfoView(message, bubbleAlignment)
              : getStatusInfoView(message, bubbleAlignment, currentIndex);
          }, [hasTemplate, message, bubbleAlignment, currentIndex, getStatusInfoView]);

         
          const ReplyView = useMemo(() => {
            if (templates && templates.length > 0) {
              return ChatConfigurator.dataSource.getReplyView?.(message, mergedTheme, {
                onReplyClick: (messageId: string) => {
                  scrollToMessage(messageId);
                },
              }) || null;
            }
            return hasTemplate?.ReplyView?.(message, bubbleAlignment) || null;
          }, [hasTemplate, message, bubbleAlignment, mergedTheme, templates]);

          // Hooks run before the template check so every render calls the same hooks.
          const onLongPress = useCallback(() => {
            // Ensure the keyboard is dismissed before showing options so the action sheet / menu isn't obscured
            Keyboard.dismiss();

            if (message.getDeletedBy() != null) return;

            if (!message.getId()) {
              // Offline: an unsent row offers Retry and Delete (R162).
              if (offlineReceiptOf(message) !== null) openUnsentMessageOptions(message);
              return;
            }
            // console.log({hasTemplate});

            setSelectedMessage(message);
            hasTemplate && openOptionsForMessage(message, hasTemplate);
          }, [hasTemplate, message, openOptionsForMessage]);

          const onPress = useCallback(() => {
            Keyboard.dismiss();
          }, []);

          // Swipe-to-reply functionality
          const onReply = useCallback(() => {
            if (message.getDeletedBy() != null) return;
            if (!message.getId()) return;

            CometChatMessageEvents.emit(CometChatMessageEvents.ccReplyToMessage, {
              message: message,
              status: messageStatus.inprogress,
            });
          }, [message]);

          // Moderation gate for swipe-to-reply, read on release.
          const canReply = useCallback(() => {
            const moderationStatus = getModerationStatus(message);
            const isOutgoing = message.getSender()?.getUid() === loggedInUser.current?.getUid();
            return !(isOutgoing && moderationStatus && moderationStatus !== "approved" && moderationStatus !== "unmoderated");
          }, [message]);

          if (hasTemplate) {
            if (hasTemplate?.BubbleView) return hasTemplate?.BubbleView(message);

            // Disable swipe-to-reply for agent ("@agentic") messages. Covers both the
            // 1:1 AI chat (isAgenticUser, whole conversation) and agent messages inside a
            // group — where the reply context-menu option is already removed, so the swipe
            // gesture is suppressed to match (otherwise mobile users could still swipe-reply).
            const isAgenticMessage =
              isAgenticUser ||
              message.getSender?.()?.getRole?.() === "@agentic" ||
              message.getCategory?.() === MessageCategoryConstants.agentic;
            // The agent's own replies are markdown, which has no natural width: let them fill.
            const fillWidth =
              message.getCategory?.() === MessageCategoryConstants.agentic ||
              message.getCategory?.() === MessageCategoryConstants.stream;

            return (
              message.getCategory() === MessageCategoryConstants.action || isAgenticMessage ? (
                <View style={staticStyles.positionRelative}>
                  <TouchableOpacity
                    activeOpacity={1}
                    onPress={Platform.OS === "ios" ? onPress : undefined}
                    onLongPress={() => (showOptions ? onLongPress() : undefined)}
                  >
                    <CometChatMessageBubble
                      id={`${message.getId()}`}
                      LeadingView={LeadingView}
                      HeaderView={HeaderView}
                      FooterView={FooterView}
                      ReplyView={ReplyView}
                      alignment={isThreaded ? "left" : bubbleAlignment}
                      ContentView={ContentView}
                      ThreadView={ThreadedView}
                      BottomView={BottomView}
                      StatusInfoView={StatusInfoView}
                      style={getCurrentBubbleStyle(message)}
                      fillWidth={fillWidth}
                    />
                  </TouchableOpacity>
                </View>
              ) : (
                <SwipeToReplyView onReply={onReply} canReply={canReply}>
                  <View style={staticStyles.positionRelative}>
                    <TouchableOpacity
                      activeOpacity={1}
                      onPress={Platform.OS === "ios" ? onPress : undefined}
                      onLongPress={() => (showOptions ? onLongPress() : undefined)}
                    >
                      <CometChatMessageBubble
                        id={`${message.getId()}`}
                        LeadingView={LeadingView}
                        HeaderView={HeaderView}
                        FooterView={FooterView}
                        ReplyView={ReplyView}
                        alignment={isThreaded ? "left" : bubbleAlignment}
                        ContentView={ContentView}
                        ThreadView={ThreadedView}
                        BottomView={BottomView}
                        StatusInfoView={StatusInfoView}
                        style={getCurrentBubbleStyle(message)}
                      />
                    </TouchableOpacity>
                  </View>
                </SwipeToReplyView>
              )
            );
          } else {
            return null;
          }
        },
        [
          mergedTheme,
          templates,
          templatesMap,
          getCurrentBubbleStyle,
          getThreadView,
          getFooterView,
          getLeadingView,
          getAlignment,
          highlightedMessageId,
        ]
      );

      const getSentAtTimestamp = useCallback((item: any) => {
        return item.getSentAt() ? item.getSentAt() * 1000 : Date.now();
      }, []);


      //extract once per item
      const sentAtToMs = useCallback((msg?: any): number | undefined => {
        if (!msg) return undefined;
        const raw = typeof msg.getSentAt === "function"
          ? msg.getSentAt()
          : (msg?.sentAt ?? msg?.sent_at ?? msg?.sentOn ?? msg?.senton);
        if (raw === undefined || raw === null) return undefined;
        return raw < 1e12 ? raw * 1000 : raw;
      }, []);

      const makeDayKey = useCallback((ms?: number | undefined) => {
        if (!ms) return null;
        const d = new Date(ms);
        // use local date parts so "Today" follows user's timezone
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
      }, []);

      const messageDayKeys = useMemo(() => {
        return messagesList.map((m) => {
          const ms = sentAtToMs(m);
          return makeDayKey(ms); // null if no timestamp
        });
      }, [messagesList]);

      //extract once per item
      const isSameLocalDay = useCallback((ms?: number) => {
        if (!ms) return false;
        const now = new Date();
        const date = new Date(ms);
        return (
          date.getFullYear() === now.getFullYear() &&
          date.getMonth() === now.getMonth() &&
          date.getDate() === now.getDate()
        );
      }, []);

      // Memoize separator calculation with cache
      const separatorCache = useRef(new Map<string, boolean>());
      const shouldShowSeparator = useCallback((index: number, currentMs?: number, nextMs?: number) => {
        const cacheKey = `${index}-${currentMs}-${nextMs}`;

        if (separatorCache.current.has(cacheKey)) {
          return separatorCache.current.get(cacheKey)!;
        }

        const listLength = messagesContentListRef.current.length;

        // Last item in small list
        if (index === listLength - 1 && listLength < SMALL_LIST_THRESHOLD) {
          separatorCache.current.set(cacheKey, true);
          return true;
        }

        // Different days
        if (currentMs && nextMs) {
          const currentDate = new Date(currentMs).getDate();
          const nextDate = new Date(nextMs).getDate();
          const result = currentDate !== nextDate;
          separatorCache.current.set(cacheKey, result);
          return result;
        }

        separatorCache.current.set(cacheKey, false);
        return false;
      }, []);

      // Clear cache when messages change
      useEffect(() => {
        separatorCache.current.clear();
      }, [messagesList.length]);

      const getDayHeaderString = useCallback((ms?: number | undefined) => {
        if (!ms) return undefined;
        if (isSameLocalDay(ms)) return t("TODAY") || "Today";
        return dateSeparatorPattern ? dateSeparatorPattern(ms) : undefined;
      }, [isSameLocalDay, t, dateSeparatorPattern]);

      const RenderMessageItem = useCallback(
        ({
          item,
          theme,
          idx,
        }: {
          item: CometChat.BaseMessage;
          theme: CometChatTheme;
          idx: number;
        }) => {
          const index = idx;
          lastMessageDate.current = getSentAtTimestamp(item);
          const id = typeof item?.getId === 'function' ? item.getId() : (item as any)?.id;
          const muid = typeof item?.getMuid === 'function' ? item.getMuid() : (item as any)?.muid;
          // Offline: an own message keeps one key from compose to ack (no remount); else today's.
          return (
            <React.Fragment key={offlineRenderKey(item, loggedInUser.current?.getUid?.()) ?? `${id}_${muid}`}>
              <MessageView message={item} currentIndex={index} />
            </React.Fragment>
          );
        },
        [themeMode] // Only recreate when theme mode changes - MessageView accessed via closure
      );

      const keyExtractor = useCallback((item: any, index: number) => {
        // Safely check if methods exist before calling them
        const id = typeof item?.getId === 'function' ? item.getId() : item?.id;
        const muid = typeof item?.getMuid === 'function' ? item.getMuid() : item?.muid;


        // Offline: an own message the SDK handled keeps one key from compose to ack.
        const offlineKey = offlineRenderKey(item, loggedInUser.current?.getUid?.());
        if (offlineKey) return offlineKey;

        // For stream messages in agentic mode, use a unique combination
        // to prevent duplicate keys when navigating between chat and history
        if (item?.isStreamMessage) {
          const targetId = item?.targetMessageId || '';
          return `stream_${id}_${targetId}_${index}`;
        }

        // Use id + muid if both exist
        if (id && muid) {
          return `${id}_${muid}`;
        }


        // Use muid if id doesn't exist (pending message)
        if (muid) {
          return `muid_${muid}`;
        }


        // Use id if muid doesn't exist
        if (id) {
          return `id_${id}`;
        }


        // Fallback to index if neither exist (should not happen, but prevents duplicates)
        if (__DEV__) {
          console.warn('[MessageList] Message without id or muid at index:', index, item);
        }
        return `index_${index}`;
      }, []);

      // `tight` collapses the gap between two consecutive messages of the SAME batch so a
      // fanned-out mixed batch (images + files + audio…) reads as one grouped message.
      const itemSeparator = useCallback(
        (tight?: boolean) => (
          <View style={tight ? staticStyles.itemSeparatorTight : staticStyles.itemSeparator} />
        ),
        [staticStyles]
      );

      const getAgentEmptyView = useCallback(() => {
        if (!user) return <></>;

        const userMetadata = user.getMetadata() as any;
        const displaySuggestions =
          suggestedMessages.length > 0
            ? suggestedMessages
            : (userMetadata?.suggestedMessages as string[]) || [];

        const isDark = mergedTheme.mode === "dark";
        const { background2, textPrimary, textSecondary, borderLight, primary, textTertiary } =
          mergedTheme.color;

        const avatarURL = user.getAvatar();
        const isSVG = avatarURL && (avatarURL.includes(".svg") || avatarURL.includes("svg"));
        const imageSource = !isSVG && avatarURL ? { uri: avatarURL } : undefined;

        return (
          <ScrollView
            contentContainerStyle={staticStyles.emptyScrollView}
            showsVerticalScrollIndicator={false}
          >
            <View style={staticStyles.emptyContainer}>
              {emptyChatImageView || (
                <CometChatAvatar
                  image={imageSource}
                  name={user.getName()}
                  style={{
                    containerStyle: {
                      ...staticStyles.avatarContainer,
                      backgroundColor: mergedTheme.avatarStyle.containerStyle?.backgroundColor,
                    },
                    imageStyle: staticStyles.avatarImage,
                    textStyle: {
                      ...staticStyles.avatarText,
                      color: mergedTheme.avatarStyle.textStyle?.color,
                    },
                  }}
                />
              )}

              {emptyChatGreetingView || (
                <Text
                  style={{
                    fontSize: theme.typography.heading4.medium.fontSize,
                    fontWeight: theme.typography.heading4.medium.fontWeight,
                    textAlign: "center",
                    color: textPrimary,
                  }}
                >
                  {userMetadata?.greetingMessage ??
                    t("AI_AGENT_GREETING").replace("{name}", () => user.getName())}
                </Text>
              )}

              {emptyChatIntroMessageView || (
                <Text
                  style={{
                    fontSize: theme.typography.body.regular.fontSize,
                    fontWeight: theme.typography.body.regular.fontWeight,
                    marginBottom: theme.spacing.spacing.s5,
                    textAlign: "center",
                    lineHeight: 22,
                    paddingHorizontal: 20,
                    color: textTertiary,
                  }}
                >
                  {userMetadata?.introductoryMessage ?? t("AI_AGENT_INTRO")}
                </Text>
              )}

              {!hideSuggestedMessages && displaySuggestions?.length > 0 && (
                <View style={staticStyles.suggestionsWrap}>
                  {displaySuggestions.map((suggestion, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={{
                        borderRadius: 20,
                        paddingHorizontal: theme.spacing.spacing.s4,
                        paddingVertical: theme.spacing.spacing.s2,
                        margin: theme.spacing.margin.m1,
                        borderWidth: 1,
                        backgroundColor: isDark ? theme.color.background1 : theme.color.background1,
                        borderColor: isDark
                          ? mergedTheme.color.borderDefault
                          : mergedTheme.color.borderDefault,
                        flexDirection: "row",
                        alignItems: "center",
                        maxWidth: "100%",
                      }}
                      onPress={() => {
                        if (onSuggestedMessageClick) {
                          onSuggestedMessageClick(suggestion);
                        } else {
                          CometChatUIEventHandler.emitUIEvent("ccComposeMessage", {
                            text: suggestion,
                          });
                        }
                      }}
                    >
                      <Text
                        style={{
                          fontWeight: theme.typography.body.regular.fontWeight,
                          fontSize: theme.typography.body.regular.fontSize,
                          color: textSecondary,
                          paddingEnd: mergedTheme.spacing.padding.p2,
                          flexShrink: 1,
                        }}
                      >
                        {suggestion}
                      </Text>
                      <Icon size={14} name='right-arrow' color={theme.color.iconSecondary} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        );
      }, [
        user,
        suggestedMessages,
        hideSuggestedMessages,
        emptyChatGreetingView,
        emptyChatIntroMessageView,
        emptyChatImageView,
        onSuggestedMessageClick,
        mergedTheme,
        t,
      ]);

      const fetchConversationStarters = (): Promise<string[]> => {
        const receiverId = user?.getUid() ?? group?.getGuid() ?? '';
        const receiverType = user
          ? CometChat.RECEIVER_TYPE.USER
          : CometChat.RECEIVER_TYPE.GROUP;
        return CometChat.getConversationStarter(receiverId, receiverType);
      };

      const fetchSmartReplies = (): Promise<string[]> => {
        const msg = latestReceivedMessageRef.current;
        if (!msg) return Promise.resolve([]);
        const receiverId = user?.getUid() ?? group?.getGuid() ?? '';
        const receiverType = user
          ? CometChat.RECEIVER_TYPE.USER
          : CometChat.RECEIVER_TYPE.GROUP;
        return CometChat.getSmartReplies(receiverId, receiverType)
          .then((res) => Object.values(res) as string[]);
      };

      // ponytail: group action messages (e.g. "X joined the group") aren't real
      // conversation messages, so they shouldn't hide the conversation starter chips (ENG-36769).
      const hasOnlyActionMessages = useMemo(
        () =>
          messagesList.length > 0 &&
          messagesList.every(
            (m) => m?.getCategory?.() === MessageCategoryConstants.action
          ),
        [messagesList]
      );

      const getEmptyStateView = useCallback(() => {
        const isAgenticUserCheck = user?.getRole?.() === "@agentic";

        if (isAgenticUserCheck) {
          return getAgentEmptyView();
        }
        if (showConversationStarters) {
          return (
            <View style={{ flex: 1, justifyContent: 'flex-end' }}>
              <CometChatConversationStarter
                getConversationStarters={fetchConversationStarters}
                onSuggestionClicked={(text) => onSuggestedMessageClick?.(text)}
              />
            </View>
          );
        }
        if (EmptyView)
          return (
            <>
              <ScrollView contentContainerStyle={{}}>{EmptyView()}</ScrollView>
            </>
          );
        return (
          <ErrorEmptyView
            containerStyle={
              (mergedTheme.messageListStyles.emptyStateStyle?.containerStyle ??
                mergedTheme?.messageListStyles.containerStyle) as ViewStyle
            }
            titleStyle={mergedTheme.messageListStyles.emptyStateStyle?.textStyle as TextStyle}
          />
        );
      }, [mergedTheme, EmptyView, getAgentEmptyView, user, group, showConversationStarters]);

      const getErrorStateView = useCallback(() => {
        if (hideError) return null;
        if (ErrorView) return ErrorView();
        if (offlineMiss) {
          // D84 rule 3: offline with nothing saved: the offline state, no Retry.
          return (
            <ConnectStateView
              testID={CONTRACT_IDS.emptyConnectToLoad}
              title={t(OFFLINE_STRING_KEYS.connectToLoadMessages)}
              containerStyle={mergedTheme.messageListStyles.errorStateStyle?.containerStyle}
              titleStyle={mergedTheme.messageListStyles.errorStateStyle?.titleStyle}
              subtitleStyle={mergedTheme.messageListStyles.errorStateStyle?.subtitleStyle}
            />
          );
        }
        return (
          <ErrorEmptyView
            title={t("OOPS")}
            subTitle={t("SOMETHING_WENT_WRONG")}
            tertiaryTitle={t("WRONG_TEXT_TRY_AGAIN")}
            Icon={
              <Icon
                name='error-state'
                size={mergedTheme.spacing.spacing.s15 * 2}
                icon={mergedTheme.messageListStyles.errorStateStyle?.icon}
                height={mergedTheme.messageListStyles.errorStateStyle?.iconStyle?.height}
                width={mergedTheme.messageListStyles.errorStateStyle?.iconStyle?.width}
                imageStyle={mergedTheme.messageListStyles.errorStateStyle?.iconStyle}
                containerStyle={mergedTheme.messageListStyles.errorStateStyle?.iconContainerStyle}
              />
            }
            containerStyle={mergedTheme.messageListStyles.errorStateStyle?.containerStyle}
            titleStyle={mergedTheme.messageListStyles.errorStateStyle?.titleStyle}
            subTitleStyle={mergedTheme.messageListStyles.errorStateStyle?.subtitleStyle}
          />
        );
      }, [mergedTheme, offlineMiss]);

      const getLoadingStateView = useCallback(() => {
        if (LoadingView) return LoadingView();

        return (
          <View style={staticStyles.skeletonPadding}>
            <MessageSkeleton />
          </View>
        );
      }, []);

      const fetchNextMessages = async () => {
        if (positioningRef.current) {
          deferredPagingRef.current.newer = true;
          return;
        }
        if (loadingMessagesRef.current || !hasTargetMessageId) return;

        if (messagesContentListRef.current.length === 0) return;

        const newestMessage = messagesContentListRef.current[0];
        const offlineRead = isOfflineOn(); // gate read once for this read
        // Offline: anchor on the newest row WITH a server id (an unsent row has none, UIK-READ-06).
        const newestMessageId = offlineRead
          ? newestServerId(messagesContentListRef.current) || newestMessage.getId()
          : newestMessage.getId();
        setBottomLoading(true);
        loadingMessagesRef.current = true;
        const readGen = jumpGenRef.current; // a jump during the read drops its answer

        try {
          // Filtered like the main list (see getMessagesAroundId): scrolling down after a jump
          // must not pull in hidden edit/delete records as empty rows either.
          let nextMessagesRequest = applyFilterToRequest(
            new CometChat.MessagesRequestBuilder().setLimit(30).setMessageId(newestMessageId),
            readFilter()
          );

          if (user) {
            nextMessagesRequest = nextMessagesRequest.setUID(user.getUid());
          }
          if (group) {
            nextMessagesRequest = nextMessagesRequest.setGUID(group.getGuid());
          }
          if (!parentMessageId) {
            nextMessagesRequest = nextMessagesRequest.hideReplies(true);
          }
          // Thread: Server includes only relevant messages
          else {
            nextMessagesRequest = nextMessagesRequest
              .setParentMessageId(Number(parentMessageId))
              .hideReplies(false);
            if (isAgenticUser) {
              nextMessagesRequest = nextMessagesRequest.withParent(true);
            }
          }

          if (offlineRead) {
            offlinePathUsedRef.current = true;
            newerReadSeqRef.current++;
            const opGen = listOpGenRef.current;
            let cachedKeys = new Set<string>();
            let paintedKeys: string[] = [];
            await fetchTwoPhase<any>(
              nextMessagesRequest.build(),
              "next",
              {
                onCached: (page) => {
                  cachedKeys = cachedKeysOf(page);
                  const listed = cachedKeysOf(messagesContentListRef.current);
                  paintedKeys = [...cachedKeys].filter((key) => !listed.has(key));
                  applyOfflineResult(upsertSortedDesc(messagesContentListRef.current, page));
                },
                onServer: (page) => {
                  applyOfflineResult(
                    dropUnjoinedCachedPageDesc(
                      reconcileServerPageDesc(messagesContentListRef.current, cachedKeys, page),
                      paintedKeys,
                      [...cachedKeys],
                      page,
                      "next"
                    )
                  );
                  // Only an empty online page says the newest end is reached.
                  if (page.length === 0) setHasTargetMessageId(false);
                  setOfflineNewerBlocked(false);
                },
                onError: (error, failedOffline) => {
                  if (failedOffline || sdkConnected() === false) {
                    // D84 rule 2 and 9: not connected keeps the rows with "Connect to load more" at the
                    // newer edge (no onError); the page loads by itself when the connection is back.
                    setOfflineNewerBlocked(true);
                    return;
                  }
                  // D84 rule 5: a real error is reported once (the user's scroll started the read).
                  onError && onError(error as CometChat.CometChatException);
                },
              },
              () => opGen !== listOpGenRef.current
            );
            return;
          }
          const nextMessages = await nextMessagesRequest.build().fetchNext();
          if (readGen !== jumpGenRef.current) return;
          if (nextMessages.length > 0) {

            const existingIds = new Set(messagesContentListRef.current.map(m => m.getId()));
            const uniqueNewMessages = nextMessages.filter(m => !existingIds.has(m.getId()));

            if (uniqueNewMessages.length > 0) {
              const reversedNewMessages = uniqueNewMessages.reverse();
              messagesContentListRef.current = [
                ...reversedNewMessages,
                ...messagesContentListRef.current
              ];

              setMessagesList(messagesContentListRef.current);
              onLoad && onLoad([...messagesContentListRef.current].reverse());
            }
          } else {
            setHasTargetMessageId(false);
          }
        } catch (error) {
          console.error('[fetchNextMessages] Error:', error);
        } finally {
          // After a jump the flags belong to the jump (and any read it let start).
          if (readGen === jumpGenRef.current) {
            setBottomLoading(false);
            loadingMessagesRef.current = false;
          }
        }
      };

      // The latest paging functions, for a page deferred while the list was being positioned.
      pagingFnsRef.current = { older: getPreviousMessages, newer: fetchNextMessages };
      fetchNextMessagesRef.current = fetchNextMessages;

      const renderFooter = () => {
        if (!bottomLoading) return null;
        return (
          <View style={staticStyles.footerContainer}>
            <ActivityIndicator size='small' color={mergedTheme.color.primary} />
          </View>
        );
      };

      const scrollHandler = (event: any) => {
        /********************************************************************************
             * layoutMeasurement.height: The height of the visible area within the ScrollView.
             * contentOffset.y: The current vertical scroll position (distance from the top of the content).
                                The y value in contentOffset indicates how far the top edge of the visible area is from the top of the scrollable content.
                                For example:
                                   If contentOffset.y is 0, the top of the visible area is aligned with the top of the content.
                                   If contentOffset.y is 50, the top of the visible area is 50 units (pixels) below the top of the content.
             * contentSize.height: The total height of the scrollable content.
            *********************************************************************************/
        const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
        currentScrollPosition.current.y = contentOffset.y;
        currentScrollPosition.current.contentHeight = contentSize.height;

        if (currentScrollPosition.current.layoutHeight != layoutMeasurement.height) {
          currentScrollPosition.current.layoutHeight = layoutMeasurement.height;
        }
        if (currentScrollPosition.current.scrollViewHeight !== contentSize.height) {
          currentScrollPosition.current.scrollViewHeight = contentSize.height;
        }

        const nearBottom = isNearBottom();
        setHideScrollToBottomButton(nearBottom);
        retryOlderOnScroll();

        if (nearBottom && temporaryMessageListRef.current.length > 0) {
          // Merge temporary messages when scrolling near bottom
          messagesContentListRef.current = [
            ...temporaryMessageListRef.current,
            ...messagesContentListRef.current,
          ];
          temporaryMessageListRef.current = [];

          // Update latestMessageRef after merge
          if (messagesContentListRef.current.length > 0) {
            latestMessageRef.current = messagesContentListRef.current[0];
          }

          setMessagesList([...messagesContentListRef.current]);
          onLoad && onLoad([...messagesContentListRef.current].reverse());

          setUnreadCount(0);

          if (hasManuallyMarkedUnread) {
            setHasManuallyMarkedUnread(false);
          }

          if (messagesContentListRef.current.length > 0) {
            const latestMessage = messagesContentListRef.current[0];
            markMessageAsRead(latestMessage);
          }
        }
      };

      const scrollToBottom = useCallback((scrollToFirstUnread = false) => {
        // Merge temporary messages when scrolling to bottom
        if (temporaryMessageListRef.current.length > 0) {
          messagesContentListRef.current = [
            ...temporaryMessageListRef.current,
            ...messagesContentListRef.current,
          ];
          temporaryMessageListRef.current = [];

          // Update latestMessageRef after merge
          if (messagesContentListRef.current.length > 0) {
            latestMessageRef.current = messagesContentListRef.current[0];
          }

          setMessagesList([...messagesContentListRef.current]);
          onLoad && onLoad([...messagesContentListRef.current].reverse());

          if (hasManuallyMarkedUnread) {
            setHasManuallyMarkedUnread(false);
          }
        }

        setUnreadCount(0);
        setHideScrollToBottomButton(true);
        messageListRef.current?.scrollToOffset({ offset: 0 });
        // Clear navigation flags
        setHasTargetMessageId(false);
        setHighlightedMessageId(null);
        setHasManuallyMarkedUnread(false);

        // Mark latest message as read if available
        if (messagesContentListRef.current.length > 0) {
          const latestMessage = messagesContentListRef.current[0];
          markMessageAsRead(latestMessage);
        }
        // setNavigatedFromSearch(false); // navigatedFromSearch is a prop, cannot set it
      }, [hasTargetMessageId, messagesList.length]);

      const handleScrollInternal = useCallback((event: any) => {
        scrollHandler(event);
      }, [scrollHandler]);


      const handleScrollToIndexFailed = useCallback((error: any) => {

        // Calculate dynamic average height from measured items
        const measuredItems = Array.from(itemPositions.values());
        let averageHeight = AVERAGE_ITEM_LENGTH;

        if (measuredItems.length > 0) {
          const totalHeight = measuredItems.reduce((sum, item) => sum + item.height, 0);
          averageHeight = totalHeight / measuredItems.length;
        }

        // Scroll to estimated position to load more items
        const targetOffset = error.index * averageHeight;

        messageListRef.current?.scrollToOffset({
          offset: targetOffset,
          animated: true,
        });

        // After scrolling to load more items, retry scrollToIndex
        setTimeout(() => {
          if (messageListRef.current) {
            try {
              messageListRef.current.scrollToIndex({
                index: error.index,
                animated: true,
                viewPosition: 0.5, // For inverted FlatList
              });
            } catch (retryError) {
              console.warn('Retry scrollToIndex also failed:', retryError);
            }
          }
        }, 300); // Wait for items to load
      }, [itemPositions]);



      // Clear item positions when messages list changes significantly
      // Don't clear on minor changes (like adding one message) or when navigating
      useEffect(() => {
        const lengthDiff = Math.abs(messagesList.length - prevMessagesLength.current);
        const isSignificantChange = lengthDiff > 5; // Only clear if 5+ messages added/removed

        if (isSignificantChange) {
          setItemPositions(new Map());
        }

        prevMessagesLength.current = messagesList.length;
      }, [messagesList.length]);

      // Handle layout measurement for accurate scrolling
      const handleItemLayout = useCallback((event: any, messageId: string) => {
        const { y, height } = event.nativeEvent.layout;
        setItemPositions(prev => {
          const newMap = new Map(prev);
          newMap.set(messageId, { y, height });
          return newMap;
        });
      }, []);
      //
      // Configuration for determining when list items are considered "viewable" (visible on screen)
      // itemVisiblePercentThreshold: 50 means an item is viewable when at least 50% of it is visible
      // This is used by onViewableItemsChanged to detect when messages come into view for auto-read functionality
      const viewabilityConfig = useRef({
        itemVisiblePercentThreshold: 50,
      }).current;

      // This function handles marking the conversation as read ONLY when the user scrolls
      // to the "New Message" indicator (the first unread message).
      // This preserves the unread count while the user is viewing searched messages.
      const handleViewableItemsChanged = useCallback(({ viewableItems }: any) => {
        if (navigatedFromSearch && newMessageIndicatorId && unreadCount > 0 && !hasManuallyMarkedUnread) {
          const indicatorItem = viewableItems.find(
            (item: any) => String(item.item.getId()) === newMessageIndicatorId
          );

          if (indicatorItem) {
            // Mark entire conversation as read when user scrolls to the unread indicator
            if (user) {
              CometChat.markConversationAsRead(user.getUid(), CometChat.RECEIVER_TYPE.USER).catch((e) => {
                console.log("Error marking user conversation as read", e);
              });
            } else if (group) {
              CometChat.markConversationAsRead(group.getGuid(), CometChat.RECEIVER_TYPE.GROUP).catch((e) => {
                console.log("Error marking group conversation as read", e);
              });
            }
            setUnreadCount(0);
            CometChatUIEventHandler.emitMessageEvent(MessageEvents.ccMessageRead, {
              message: indicatorItem.item,
            });
          }
        }
      }, [navigatedFromSearch, newMessageIndicatorId, unreadCount, user, group, hasManuallyMarkedUnread, parentMessageId]);



      // Optimized FlatList renderItem using memoized component
      // Dev and sample builds only: the row list of every committed frame (TEST-PLAN §3.3).
      useEffect(() => {
        probeFrame("messages", () =>
          messagesList.map((item: any, index: number) => ({
            key: keyExtractor(item, index),
            id: serverIdOf(item),
            state: contractRowState(item),
            item,
          }))
        );
      }, [messagesList, keyExtractor]);

      const memoizedRenderItem = useCallback(
        ({ item, index }: any) => {
          const nextItem = messagesContentListRef.current[index + 1];
          const prevItem = messagesContentListRef.current[index - 1];
          // Collapse this row's vertical padding (and the separator) toward a neighbour that belongs
          // to the SAME fan-out batch, so a mixed batch (images + files + audio…) reads as one grouped
          // message. Gated on a shared batchId + sender on the NEIGHBOUR alone — that already proves a
          // real multi-message batch, so we do NOT also require the `batchSize > 1` metadata field,
          // which can be absent on reloaded messages and silently left the batch un-clubbed (the big
          // gap). A lone batchId (single-attachment send) has no same-batch neighbour → never tightened.
          // List is inverted: index+1 = older (above), index-1 = newer (below); tightTop shrinks toward
          // the older member, tightBottom toward the newer.
          const tightTop = isSameBatchGroup(item, nextItem);
          const tightBottom = isSameBatchGroup(item, prevItem);
          const currentItemMs = sentAtToMs(item);
          const nextItemMs = sentAtToMs(nextItem);
          const showSeparator = shouldShowSeparator(index, currentItemMs, nextItemMs);
          const ms = currentItemMs ?? Date.now();
          const itemId = typeof item?.getId === 'function' ? item.getId() : (item as any)?.id;
          const isHighlighted = highlightedMessageId === String(itemId);
          const dayHeaderString = getDayHeaderString(ms);
          // Show the "New Messages" indicator above a message if:
          // - startFromUnreadMessages is enabled (to indicate unread messages start here), OR
          // - showMarkAsUnreadOption is enabled (to show where a message was marked as unread)
          // - OR navigatedFromSearch is true (when navigating from search to unread messages)
          // - and this message matches the newMessageIndicatorId
          // - and NOT in agentic mode (agentic chats don't support unread indicators)
          const showNewMessageIndicator = !isAgenticUser && (startFromUnreadMessages || showMarkAsUnreadOption || navigatedFromSearch) && newMessageIndicatorId === String(item.getId());

          return (
            <View {...messageRowContractProps(keyExtractor(item, index), item)}>
              <MessageListItem
                item={item}
                index={index}
                showSeparator={showSeparator}
                isHighlighted={isHighlighted}
                highlightAnimatedValue={highlightAnimatedValue}
                theme={mergedTheme}
                themeMode={themeMode}
                timestamp={ms}
                dayHeaderString={dayHeaderString}
                RenderMessageItem={RenderMessageItem}
                itemSeparator={itemSeparator}
                tightTop={tightTop}
                tightBottom={tightBottom}
                staticStyles={staticStyles}
                onLayout={handleItemLayout}
                showNewMessageIndicator={showNewMessageIndicator}
                NewMessageIndicatorView={NewMessageIndicatorView}
                newMessageIndicatorStyle={newMessageIndicatorStyle}
                newMessageIndicatorText={newMessageIndicatorText}
              />
            </View>
          );
        },
        [
          mergedTheme,
          themeMode,
          highlightedMessageId,
          highlightAnimatedValue,
          sentAtToMs,
          shouldShowSeparator,
          getDayHeaderString,
          itemSeparator,
          RenderMessageItem,
          handleItemLayout,
          newMessageIndicatorId,
          NewMessageIndicatorView,
          newMessageIndicatorStyle,
          newMessageIndicatorText,
          startFromUnreadMessages,
          showMarkAsUnreadOption,
          navigatedFromSearch,
          isAgenticUser,
          keyExtractor
        ]
      );


      // §8.3a — reorder each batch's messages by batchIndex for display, so a batch always
      // shows in the sender's order even if the kinds arrived out of order (independent uploads).
      // Keep the neighbour-lookup ref pointing at the SAME ordered list the FlatList renders,
      // so batch grouping (avatar-first / receipt-last) and the pager stay index-consistent.
      const orderedMessagesList = useMemo(() => orderBatchRuns(messagesList), [messagesList]);
      messagesContentListRef.current = orderedMessagesList;

      return (
        <LayoutDirectionContext.Provider value={direction}>
        <CometChatBatchMediaContext.Provider value={batchMediaContextValue}>
        <View style={[mergedTheme.messageListStyles.containerStyle, directionStyle(direction)]}>
          {listState == "loading" && messagesList.length == 0 ? (
            getLoadingStateView()
          ) : listState == "error" ? (
            getErrorStateView()
          ) : (
            messagesList.length == 0 ? (
              offlineFooter === "connect" ? (
                // Offline ON, a chat never cached: nothing invented, and a way to try again (P6).
                <View style={staticStyles.listContainer}>
                  <View style={{ flex: 1 }}>{getEmptyStateView()}</View>
                  <ConnectToLoadMore
                    t={t}
                    onRetry={retryOfflineOlderPage}
                    textColor={mergedTheme.color.textSecondary as string}
                    containerStyle={mergedTheme.messageListStyles?.offlineStyles?.footerStyle?.containerStyle}
                    textStyle={mergedTheme.messageListStyles?.offlineStyles?.footerStyle?.textStyle}
                  />
                </View>
              ) : (
                getEmptyStateView()
              )
            ) : (
              <View style={staticStyles.listContainer}>
                {HeaderView && (
                  <View style={staticStyles.headerContainer}>
                    <HeaderView
                      group={group}
                      user={user}
                      id={{
                        guid: group && (group as any)["guid"],
                        uid: user && (user as any)["uid"],
                        parentMessageId: parentMessageId,
                      }}
                    />
                  </View>
                )}
                {loadingMessages && (
                  <View style={staticStyles.activityIndicatorContainer}>
                    <ActivityIndicator size='small' color={mergedTheme.color.primary} />
                  </View>
                )}

                {/* Navigation loading for far message fetching and scroll operations */}
                {navigationLoading && (getLoadingStateView())}
                <FlatList
                  testID="message-list"
                  showsVerticalScrollIndicator={false}
                  ref={messageListRef}
                  onMomentumScrollEnd={handleScrollInternal}
                  onScrollBeginDrag={handleScrollInternal}
                  onScroll={handleScrollInternal}
                  inverted={true}
                  maintainVisibleContentPosition={{
                    minIndexForVisible: 0,
                  }}
                  onEndReachedThreshold={0.5}
                  onEndReached={getPreviousMessages}
                  onStartReached={fetchNextMessages}
                  onStartReachedThreshold={0.5}
                  scrollEventThrottle={16}
                  keyboardShouldPersistTaps={(Platform.OS === "ios" ? "handled" : "always") as "handled" | "always"}
                  data={orderedMessagesList}
                  extraData={themeMode}
                  keyExtractor={keyExtractor}
                  renderItem={memoizedRenderItem}
                  ListHeaderComponent={
                    offlineNewerBlocked && !bottomLoading
                      ? () => (
                          // Inverted list: the header sits at the newer end.
                          <ConnectToLoadMore
                            t={t}
                            onRetry={retryOfflineNewerPage}
                            textColor={mergedTheme.color.textSecondary as string}
                            containerStyle={mergedTheme.messageListStyles?.offlineStyles?.footerStyle?.containerStyle}
                            textStyle={mergedTheme.messageListStyles?.offlineStyles?.footerStyle?.textStyle}
                          />
                        )
                      : renderFooter
                  }
                  ListFooterComponent={
                    offlineFooter === "connect" ? (
                      <ConnectToLoadMore
                        t={t}
                        onRetry={retryOfflineOlderPage}
                        textColor={mergedTheme.color.textSecondary as string}
                        containerStyle={mergedTheme.messageListStyles?.offlineStyles?.footerStyle?.containerStyle}
                        textStyle={mergedTheme.messageListStyles?.offlineStyles?.footerStyle?.textStyle}
                      />
                    ) : undefined
                  }
                  onScrollToIndexFailed={handleScrollToIndexFailed}
                  viewabilityConfig={viewabilityConfig}
                  onViewableItemsChanged={handleViewableItemsChanged}
                  // Performance optimizations
                  windowSize={10}
                  // ENG-40210: keep clipping off. On Android it attaches/detaches rows outside Fabric's
                  // mount queue and crashes (addViewAt IndexOutOfBounds), after a push tap and on plain launch.
                  removeClippedSubviews={false}
                  maxToRenderPerBatch={5}
                  updateCellsBatchingPeriod={100}
                  initialNumToRender={15}
                />


                {/* ENG-36769: keep conversation starters visible when the group only
                    has action messages (e.g. "X joined the group") and no real messages yet */}
                {showConversationStarters && hasOnlyActionMessages && (
                  <CometChatConversationStarter
                    getConversationStarters={fetchConversationStarters}
                    onSuggestionClicked={(text) => onSuggestedMessageClick?.(text)}
                  />
                )}
                {CustomListHeader && <CustomListHeader />}
                {ongoingCallView}
                {showSmartReplies && showSmartRepliesView && (
                  <CometChatSmartReplies
                    key={smartRepliesKey}
                    getSmartReplies={fetchSmartReplies}
                    onSuggestionClicked={(text) => {
                      setShowSmartRepliesView(false);
                      onSuggestedMessageClick?.(text);
                    }}
                    closeCallback={() => setShowSmartRepliesView(false)}
                  />
                )}
                {FooterView && (
                  <View style={staticStyles.bottomZero}>
                    <FooterView
                      group={group}
                      user={user}
                      id={{
                        guid: group && (group as any)["guid"],
                        uid: user && (user as any)["uid"],
                        parentMessageId: parentMessageId,
                      }}
                    />
                  </View>
                )}
              </View>
            )
          )}

          {offlineNotice && !hideOfflineNotices ? (
            <OfflineNoticeView
              notice={offlineNotice}
              t={t}
              onDismiss={dismissOfflineNotice}
              containerStyle={mergedTheme.messageListStyles?.offlineStyles?.noticeStyle?.containerStyle}
              textStyle={mergedTheme.messageListStyles?.offlineStyles?.noticeStyle?.textStyle}
              actionTextStyle={mergedTheme.messageListStyles?.offlineStyles?.noticeStyle?.actionTextStyle}
            />
          ) : null}

          {!hideScrollToBottomButton && (
            <Pressable
              onPress={newMsgIndicatorPressed}
              style={[mergedTheme.messageListStyles.scrollToBottomButtonStyle.containerStyle]}
            >
              {unreadCount > 0 && (
                <CometChatBadge
                  style={
                    mergedTheme.messageListStyles.scrollToBottomButtonStyle.unreadCountBadgeStyle
                  }
                  count={unreadCount}
                />
              )}

              <Icon
                name='keyboard-arrow-down'
                color={mergedTheme.messageListStyles.scrollToBottomButtonStyle.iconStyle.tintColor}
                height={mergedTheme.messageListStyles.scrollToBottomButtonStyle.iconStyle.height}
                width={mergedTheme.messageListStyles.scrollToBottomButtonStyle.iconStyle.width}
                icon={mergedTheme.messageListStyles.scrollToBottomButtonStyle.icon}
                imageStyle={mergedTheme.messageListStyles.scrollToBottomButtonStyle.iconStyle}
                containerStyle={
                  mergedTheme.messageListStyles.scrollToBottomButtonStyle.iconContainerStyle
                }
              ></Icon>
            </Pressable>
          )}

          <MessageModals
            showDeleteModal={showDeleteModal}
            showReportDialog={showReportDialog}
            pinSaveConfirm={pinSaveConfirm}
            deleteItem={deleteItem}
            reportedMessageRef={reportedMessageRef}
            theme={theme}
            hideFlagRemarkField={hideFlagRemarkField}
            t={t}
            onDeleteCancel={() => {
              deleteItem.current = undefined;
              setShowDeleteModal(false);
            }}
            onDeleteConfirm={deleteMessage}
            onReportCancel={() => {
              setShowReportDialog(false);
              reportedMessageRef.current = null;
            }}
            onReportSubmit={(payload) => {
              setShowReportDialog(false);
              reportedMessageRef.current = null;
            }}
            onPinSaveCancel={() => setPinSaveConfirm(null)}
            onPinSaveConfirm={() => {
              if (pinSaveConfirm) runPinSaveAction(pinSaveConfirm.message, pinSaveConfirm.action);
              setPinSaveConfirm(null);
            }}
          />
          <MessageOptionsSheet
            bottomSheetRef={bottomSheetRef}
            isOpen={showMessageOptions.length > 0 || Boolean(ExtensionsComponent) || messageInfo}
            showMessageOptions={showMessageOptions}
            ExtensionsComponent={ExtensionsComponent}
            messageInfo={messageInfo}
            infoObject={infoObject}
            selectedMessage={selectedMessage}
            // Offline: an unsent row cannot be reacted to (it has no server id; R162 offers Retry and Delete only).
            hideReactionOption={hideReactionOption || (selectedMessage != null && offlineReceiptOf(selectedMessage) !== null)}
            quickReactionList={quickReactionList as [string, string?, string?, string?, string?]}
            templatesMap={templatesMap}
            mergedTheme={mergedTheme}
            deleteItem={deleteItem}
            pendingReportRef={pendingReportRef}
            onClose={() => {
              if (ExtensionsComponent) setExtensionsComponent(null);
              setShowMessageOptions([]);
              infoObject.current = null;
              setMessageInfo(false);
            }}
            onReactionPress={reactToMessage}
            onAddReactionPress={onAddReactionPress}
            setShowDeleteModal={setShowDeleteModal}
            setShowReportDialog={setShowReportDialog}
            setShowMessageOptions={setShowMessageOptions}
            setExtensionsComponent={setExtensionsComponent}
            setMessageInfo={setMessageInfo}
            setShowEmojiKeyboard={setShowEmojiKeyboard}
          />

          <ReactionModals
            showEmojiKeyboard={showEmojiKeyboard}
            showReactionList={showReactionList}
            selectedMessage={selectedMessage}
            selectedEmoji={selectedEmoji}
            reactionsRequestBuilder={reactionsRequestBuilder}
            onReactionListItemPress={onReactionListItemPressProp}
            onEmojiSelect={reactToMessage}
            onEmojiKeyboardClose={() => setShowEmojiKeyboard(false)}
            onReactionListClose={() => {
              setShowReactionList(false);
              setSelectedEmoji(undefined);
            }}
            onReactionListEmpty={() => {
              setShowReactionList(false);
              setSelectedEmoji(undefined);
            }}
          />
          {ToastElement}
        </View>
        </CometChatBatchMediaContext.Provider>
        </LayoutDirectionContext.Provider>
      );

    }
  )
);


const staticStyles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
    position: 'relative' as 'relative',
  },
  contentWrapper: {
    position: 'relative' as 'relative',
    zIndex: 2,
  },
  separatorContainer: {
    alignItems: 'center' as 'center',
    marginBottom: 8,
  },
  // Collapse the padding on the side of a message row that faces a same-batch neighbour,
  // so a fanned-out batch reads as one grouped message (vs the default paddingVertical: 8).
  messageTightTop: {
    paddingTop: 2,
  },
  messageTightBottom: {
    paddingBottom: 2,
  },
  // Full-bleed highlight behind a message row; the background colour is animated at the call site.
  highlightOverlay: {
    position: 'absolute' as 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 1,
  },
  // When a date separator sits above the row, drop the highlight below it (separator height).
  highlightOverlayBelowSeparator: {
    top: 40,
  },
  footerContainer: {
    padding: 10,
    alignItems: 'center' as 'center',
  },
  itemSeparator: {
    height: 8,
  },
  // Collapsed gap between two members of the same fan-out batch (grouped-message look).
  itemSeparatorTight: {
    height: 2,
  },
  loadingContainer: {
    padding: 16,
  },
  listContainer: {
    height: '100%',
    width: '100%',
  },
  headerContainer: {
    top: 0,
  },
  activityIndicatorContainer: {
    position: 'absolute' as 'absolute',
    alignSelf: 'center' as 'center',
  },
  flexOne: {
    flex: 1,
  },
  emptyScrollView: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  avatarContainer: {
    width: 60,
    height: 60,
    borderRadius: 40,
    marginBottom: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImage: {
    width: 60,
    height: 60,
    borderRadius: 40,
  },
  avatarText: {
    fontSize: 32,
    fontWeight: "bold",
    textAlign: "center",
    textAlignVertical: "center",
  },
  receiptContainer: {
    marginStart: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  receiptRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  suggestionsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    paddingHorizontal: 0,
    maxWidth: "100%",
  },
  bottomZero: {
    bottom: 0,
  },
  positionRelative: {
    position: 'relative',
  },
  flexRow: {
    flexDirection: "row",
  },
  skeletonPadding: {
    padding: 16,
  },
})


