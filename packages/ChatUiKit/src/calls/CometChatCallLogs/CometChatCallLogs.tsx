let __listenerIdCounter = 0;
import { CometChat } from "@cometchat/chat-sdk-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Image,
  Text,
  TouchableOpacity,
  View,
  GestureResponderEvent,
  ActivityIndicator,
} from "react-native";
import { CometChatAvatar, CometChatRetryButton } from "../../shared";
import { CallTypeConstants } from "../../shared/constants/UIKitConstants";
import { CometChatUIEventHandler } from "../../shared/events/CometChatUIEventHandler/CometChatUIEventHandler";
import { CallUIEvents } from "../CallEvents";
import { CallingPackage } from "../CallingPackage";
import { buildGroupMeetingMessage, CallInitiationUtils, groupCallOfflineRefusal } from "../CallInitiation";
import { isQuietRejection } from "../../shared/offline/send";
import { CometChatUIKit } from "../../shared/CometChatUiKit/CometChatUIKit";
import { CallUtils } from "../CallUtils";
import { CometChatOutgoingCall, CometChatOutgoingCallInterface } from "../CometChatOutgoingCall";
import { BackIcon } from "./resources";
import { Style } from "./style";
import { Icon } from "../../shared/icons/Icon";
import { useTheme } from "../../theme";
import { DateHelper, dateHelperInstance } from "../../shared/helper/dateHelper";
import { ErrorEmptyView } from "../../shared/views/ErrorEmptyView/ErrorEmptyView";
import { Skeleton } from "./Skeleton";
import { CometChatTheme } from "../../theme/type";
import { deepMerge } from "../../shared/helper/helperFunctions";
import { DeepPartial, ValueOf } from "../../shared/helper/types";
import { CometChatTooltipMenu, MenuItemInterface } from "../../shared/views/CometChatTooltipMenu";
import { JSX } from "react";
import { useCometChatTranslation, useLocalizedDate, LocalizedDateHelper } from "../../shared";
import { LayoutDirectionContext, directionStyle, useComponentLayoutDirection, TEXT_START } from "../../shared/helper/layoutDirection";
import { stripBidiControls } from "../../shared/helper/textDirection";

const CometChatCalls = CallingPackage.CometChatCalls;

/**
 * Props for configuring the CometChatCallLogs component.
 *
 * @interface CometChatCallLogsConfigurationInterface
 */
export interface CometChatCallLogsConfigurationInterface {
  /** Lays this component out `"ltr"` or `"rtl"`, overriding the kit's global `layoutDirection`. Not set = inherit. */
  layoutDirection?: "ltr" | "rtl";
  /** Custom component to render as the leading view for each call log item */
  LeadingView?: (call?: any) => JSX.Element;
  /** Custom component to render as the title view for each call log item */
  TitleView?: (call?: any) => JSX.Element;
  /** Custom component to render as the subtitle view for each call log item */
  SubtitleView?: (call?: any) => JSX.Element;
  /** Custom component to render as the entire item view for each call log */
  ItemView?: (call?: any) => JSX.Element;
  /** Custom component to render as the trailing view for each call log item */
  TrailingView?: (call?: any, defaultOnPress?: (call: any) => void) => JSX.Element;
  /** Custom options to render in the AppBar */
  AppBarOptions?: () => JSX.Element;
  /** Builder for custom call log requests */
  callLogRequestBuilder?: any;
  /** Date format pattern for call logs */
  datePattern?: ValueOf<typeof DateHelper.patterns>;
  /** Flag to hide the back button in the header */
  showBackButton?: boolean;
  /** Custom component to render when the call log list is empty */
  EmptyView?: () => JSX.Element;
  /** Custom component to render in case of an error */
  ErrorView?: (e: CometChat.CometChatException) => JSX.Element;
  /** Custom component to render while loading call logs */
  LoadingView?: () => JSX.Element;
  /** Flag to hide the error view */
  hideError?: boolean;
  /** Callback when the call icon is pressed */
  onCallIconPress?: (item: any) => void;
  /** Callback for handling errors */
  onError?: (e: CometChat.CometChatException) => void;
  /** Callback for when the back button is pressed */
  onBack?: () => void;
  /**
   * Callback for when a call log item is pressed.
   * Receives the raw call log object.
   */
  onItemPress?: (call: any) => void;
  /** Custom style overrides for the call logs */
  style?: DeepPartial<CometChatTheme["callLogsStyles"]>;
  /** Configuration for outgoing calls */
  outgoingCallConfiguration?: CometChatOutgoingCallInterface;
  /** Callback when the list is fetched and loaded */
  onLoad?: (list: any[]) => void;
  /** Callback when the list is empty (no items) */
  onEmpty?: () => void;
  /** Called on a long press of the default list item view */
  onItemLongPress?: (prop: { call: any }) => void;
  /** Hide the toolbar header */
  hideHeader?: boolean;
  /** Hide the loading state */
  hideLoadingState?: boolean;
  /**
   * A function to **append** more menu items on top of the default menu items for a call log.
   */
  addOptions?: (call: any) => MenuItemInterface[];
  /**
   * A function to **replace** the default menu items entirely for a call log.
   */
  options?: (call: any) => MenuItemInterface[];
}

/**
 * CometChatCallLogs component.
 *
 * This component displays a list of call logs with support for custom item views,
 * pull-to-refresh, error and empty states, as well as outgoing call initiation.
 *
 * @param {CometChatCallLogsConfigurationInterface} props - Component configuration props.
 * @returns {JSX.Element} The rendered call logs component.
 */
export const CometChatCallLogs = (props: CometChatCallLogsConfigurationInterface): JSX.Element => {
  const {
    LeadingView,
    TitleView,
    SubtitleView,
    ItemView,
    TrailingView,
    AppBarOptions,
    callLogRequestBuilder,
    showBackButton = false,
    EmptyView,
    ErrorView,
    LoadingView,
    hideError,
    onCallIconPress,
    onItemPress,
    onError,
    onBack,
    style,
    outgoingCallConfiguration,
    datePattern,
    onLoad,
    onEmpty,
    onItemLongPress,
    hideHeader,
    hideLoadingState,
    addOptions,
    options,
  } = props;
  // ENG-41333: own setting → enclosing component → global; drives the root and the context.
  const direction = useComponentLayoutDirection(props.layoutDirection);

  const [list, setList] = useState<any[]>([]);
  const [listState, setListState] = useState<"loading" | "error" | "done">("loading");
  const [showOutgoingCallScreen, setShowOutgoingCallScreen] = useState(false);

  const theme = useTheme();
  const {t} = useCometChatTranslation()
  const { formatDate } = useLocalizedDate();
  const mergedCallLogsStyle = useMemo(() => {
    return deepMerge(theme.callLogsStyles, style ?? {});
  }, [theme, style]);

  const loggedInUser = useRef<CometChat.User>(undefined);
  // This instance's name on the UI event bus, minted once PER INSTANCE. A module-scoped id is
  // shared by every mounted copy, and the bus replaces and removes listeners by name — so one
  // copy unmounting deleted every other copy's `ccCallRejected` / `ccCallEnded` handler. Same
  // fix as CometChatCallButtons.
  const [listenerId] = useState(
    () => "callEventListener_" + Date.now() + "_" + ++__listenerIdCounter
  );
  const callLogRequestBuilderRef = useRef<any>(undefined);
  const outGoingCall = useRef<CometChat.Call | CometChat.CustomMessage>(undefined);
  /** A group meeting message is being sent: a second press would send a second meeting. */
  const groupSendInFlight = useRef(false);

  // State for tooltip functionality
  const [tooltipVisible, setTooltipVisible] = useState<boolean>(false);
  const [selectedCall, setSelectedCall] = useState<any>(null);
  const tooltipPosition = useRef<{ pageX: number; pageY: number }>({
    pageX: 0,
    pageY: 0,
  });
  const [hasMoreData, setHasMoreData] = useState(true);

  /**
   * Function to build the list of menu items for the tooltip:
   * - `options(call)` completely replaces defaults
   * - `addOptions(call)` appends to the default
   * - No default menu items in this snippet; so defaults is an empty array
   */
  const buildMenuItems = (call: any): MenuItemInterface[] => {
    if (options) {
      return options(call);
    }
    let defaultMenuItems: MenuItemInterface[] = []; // no default items here
    if (addOptions) {
      return [...defaultMenuItems, ...addOptions(call)];
    }
    return defaultMenuItems;
  };

  /**
   * Show tooltip if user hasn't provided a custom onItemLongPress.
   */
  const handleItemLongPress = (call: any, e?: GestureResponderEvent) => {
    if (onItemLongPress) {
      // If the developer has provided a custom long-press handler, call that and return.
      onItemLongPress({ call });
      return;
    }
    // Otherwise, show the tooltip if there are menu items
    const items = buildMenuItems(call);
    if (items.length === 0) return;

    if (e && e.nativeEvent) {
      tooltipPosition.current = {
        pageX: e.nativeEvent.pageX,
        pageY: e.nativeEvent.pageY,
      };
    } else {
      tooltipPosition.current = { pageX: 200, pageY: 100 };
    }
    setSelectedCall(call);
    setTooltipVisible(true);
  };

  /**
   * Initializes the call log request builder.
   */
  function setRequestBuilder() {
    const reqBuilder = callLogRequestBuilder
      ? callLogRequestBuilder.setAuthToken(loggedInUser.current?.getAuthToken())
      : new CometChatCalls.CallLogRequestBuilder()
        .setLimit(30)
        .setAuthToken(loggedInUser.current?.getAuthToken() || "")
        .setCallCategory("call");
    callLogRequestBuilderRef.current = reqBuilder.build();
  }

  /**
   * Fetches the call logs using the configured request builder.
   * @param isAppending - If true, appends to existing list (for pagination). If false, replaces the list (for initial load/reload).
   */
  const fetchCallLogs = (isAppending: boolean = true) => {
    setListState("loading");
    callLogRequestBuilderRef
      .current?.fetchNext()
      .then((callLogs: any) => {
        if (callLogRequestBuilderRef.current?.limit > callLogs.length) {
          setHasMoreData(false);
        }
        if (callLogs.length > 0) {
          const updatedList = isAppending ? [...list, ...callLogs] : callLogs;
          setList(updatedList);
          onLoad && onLoad(updatedList);
        } else {
          // If no new logs are returned and the current list is empty, trigger onEmpty
          if (list.length === 0 || !isAppending) {
            onEmpty && onEmpty();
          }
        }
        setListState("done");
      })
      .catch((err: CometChat.CometChatException) => {
        onError && onError(err);
        setListState("error");
      });
  };

  /**
   * Reloads the call logs by resetting the request builder and fetching fresh data.
   * This matches the behavior of other tabs (Chats, Groups, Users).
   */
  const reloadCallLogs = () => {
    setList([]);
    setHasMoreData(true);
    setRequestBuilder();
    fetchCallLogs(false);
  };

  // Setup logged-in user and call listeners on mount.
  useEffect(() => {
    CometChat.getLoggedinUser()
      .then((u: CometChat.User | null) => {
        loggedInUser.current = u!;
        setRequestBuilder();
        fetchCallLogs();
      })
      .catch((e) => {
        onError && onError(e);
      });

    // The Chat SDK `onOutgoingCallRejected` listener that used to be here is gone with the
    // rest of the deprecated calling API. Its one job — closing the outgoing call screen when
    // the callee declines — now reaches this component as the `ccCallRejected` UI event below,
    // emitted by CometChatOutgoingCall, which is signalling-joined to the call's own session.
    // That handler was already here for a cancel and does exactly the same two things, so
    // nothing new is needed; see CometChatOutgoingCall.onRemoteEnded for how prompt it is.

    // UI event listener for call rejection and call end
    CometChatUIEventHandler.addCallListener(listenerId, {
      ccCallRejected: (call: CometChat.Call) => {
        outGoingCall.current = undefined;
        setShowOutgoingCallScreen(false);
      },
      ccCallEnded: () => {
        outGoingCall.current = undefined;
        setShowOutgoingCallScreen(false);
      },
    });

    return () => {
      // Cleanup call listeners when component unmounts
      CometChatUIEventHandler.removeCallListener(listenerId);
    };
  }, []);

  /**
   * Initiates a call based on the provided call log and type.
   *
   * @param {any} call - The call log item.
   * @param {any} type - The type of call (audio or video).
   */
  const makeCall = (call: any, type: any) => {
    if (type == CallTypeConstants.audio || type == CallTypeConstants.video) {
      let user =
        call?.getReceiverType() == "user"
          ? loggedInUser.current?.getUid() === call?.getInitiator()?.getUid()
            ? call.getReceiver()
            : call?.getInitiator()
          : undefined;
      var callType = type;

      // A GROUP call is a meeting, exactly as CometChatCallButtons starts one: the shared
      // `meeting` message whose session id is the guid, never `initiateCall` — that placed a
      // RINGING group call. The outgoing screen hands a meeting straight over to the call, and
      // the ccCallEnded it emits on leaving closes it below.
      //
      // The group is always the log's RECEIVER, whoever started the call (the initiator of a
      // call someone else started is a person, not the group). It is a Calls SDK `CallGroup`
      // (getGuid / getName / getIcon), so it is poured into a Chat SDK Group for the message.
      if (call?.getReceiverType() == "group") {
        const callGroup = call?.getReceiver?.();
        const guid = callGroup?.getGuid?.();
        if (!guid) return;
        // Never queue a group call invite while offline, exactly as CometChatCallButtons
        // refuses it (ENG-57334; see groupCallOfflineRefusal). Before the in-flight guard, so an
        // offline press is reported even while a queued send keeps the guard set.
        const offlineError = groupCallOfflineRefusal();
        if (offlineError) {
          CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallFailed, { error: offlineError });
          onError && onError(offlineError);
          return;
        }
        if (groupSendInFlight.current) return;
        let group: CometChat.Group;
        if (callGroup instanceof CometChat.Group) {
          group = callGroup;
        } else {
          group = new CometChat.Group(guid, callGroup?.getName?.() ?? "");
          if (callGroup?.getIcon?.()) group.setIcon(callGroup.getIcon());
        }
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
            console.log("[CometChatCallLogs] could not start the group call", rej);
            onError && onError(rej);
          });
        return;
      }

      var receiverID = user ? user.getUid() : undefined;
      var receiverType = user ? CometChat.RECEIVER_TYPE.USER : undefined;
      if (!receiverID || !receiverType) return;

      // Redial through `CallInitiationUtils.initiateCall` — the same helper CometChatCallButtons
      // places calls with, so the two cannot drift. They already had: this path set
      // `sessionType` but never `isPeerCall`, so a 1:1 redialled from here prepared an UNFLAGGED
      // caller session, whose cancel left the callee's phone ringing until its own 45-second
      // expiry. The helper owns both settings, the `result.error` check (`initiateCall` never
      // rejects) and the POJO-to-`CometChat.Call` hydration, and never rejects itself.
      const onInitiateFailed = (error: any) => {
        console.log("Call initialization failed with exception:", error);
        CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallFailed, { call });
        onError && onError(error);
      };

      CallInitiationUtils.initiateCall({
        receiverId: receiverID,
        receiverType,
        callType,
        receiver: user,
        sender: loggedInUser.current,
      }).then((outcome) => {
        if (outcome.kind === "failed") {
          onInitiateFailed(outcome.error);
          return;
        }
        outGoingCall.current = outcome.call;
        setShowOutgoingCallScreen(true);
        CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccOutgoingCall, {
          call: outGoingCall.current,
        });
      });
    } else {
      console.log("Invalid call type.", type);
      return;
    }
  };

  /**
   * Withdraw the outgoing call this user redialled — the hang-up on the outgoing call screen.
   *
   * The UI is dismissed FIRST, with `ccCallRejected` emitted locally rather than from inside
   * the request's result. That is RN-BUG-22: emitting only on success left the user stuck on a
   * dead call screen whenever the request failed. Hanging up is a local action and must not
   * depend on a network call. Same shape as CometChatCallButtons.cancelOutgoingCall.
   *
   * The cancel itself goes through `CallInitiationUtils.endCall` (`endRingingCall`), NOT a bare
   * `CometChatCalls.endCall`. A ringing caller always holds the session `initiateCall` prepared,
   * and `endCall` finding it announces into the room and returns `{ error: null }` without making
   * its request — so this path used to report success, tell the server nothing, and leave the
   * callee ringing. `endRingingCall` gives the prepared session up and awaits it first.
   */
  const cancelOutgoingCall = (call?: CometChat.Call) => {
    const sessionId = call?.getSessionId?.();

    try {
      call?.setStatus?.(CometChat.CALL_STATUS.CANCELLED);
    } catch (e) {
      // Not a Call model. Nothing local depends on the status.
    }
    CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallRejected, { call });

    if (!sessionId) return;
    // Never rejects: the failure comes back as `error` in the result.
    void CallInitiationUtils.endCall(sessionId, "cancelled").then((result) => {
      if (result?.error) {
        console.log("[CometChatCallLogs] endCall(cancelled) failed", result.error);
        onError && onError(result.error);
      }
    });
  };

  /**
   * Handles the press event on the call icon.
   */
  const onPress = (item: any) => {
    if (onCallIconPress) {
      onCallIconPress(item);
    } else {
      // A group row redials too, as a meeting (see makeCall). It used to be skipped here.
      if (item?.getReceiverType() == "user" || item?.getReceiverType() == "group") {
        makeCall(item, item.getType());
      }
    }
  };

  /**
   * Extracts and returns call details for display.
   */
  const getCallDetails = (call: any) => {
    const { mode, initiator, receiver, receiverType } = call;

    if (mode == "meet") {
      return {
        title: receiver["name"],
        avatarUrl: receiver["icon"],
      };
    } else if (mode == "call") {
      return {
        title:
          receiverType === "group"
            ? receiver["name"]
            : loggedInUser.current?.getUid() == initiator?.getUid()
              ? receiver["name"]
              : initiator["name"],
        avatarUrl:
          receiverType === "group"
            ? receiver["avatar"]
            : loggedInUser.current?.getUid() == initiator?.getUid()
              ? receiver["avatar"]
              : initiator["avatar"],
      };
    }
    return { title: "", avatarUrl: undefined };
  };

  /**
   * Renders each call log item.
   */
  const _render = ({ item, index }: any) => {
    // If user provides a custom item view, use that
    if (ItemView) return ItemView(item);

    const { title, avatarUrl } = getCallDetails(item);
    const callStatus = CallUtils.getCallStatusForCallLogs(item, loggedInUser.current);

    return (
      <TouchableOpacity
        onPress={() => onItemPress?.(item)}
        onLongPress={(e) => handleItemLongPress(item, e)}
      >
        <View style={mergedCallLogsStyle.itemStyle.containerStyle}>
          {LeadingView ? (
            LeadingView(item)
          ) : (
            <CometChatAvatar
              name={title}
              image={{ uri: avatarUrl }}
              style={{
                ...mergedCallLogsStyle.itemStyle.avatarStyle,
              }}
            />
          )}
          {/* flex: 1 pushes the call button to the end edge in LTR and RTL; a
              marginStart: "auto" on the TouchableOpacity alone did not under per-view RTL. */}
          <View style={{ flex: 1 }}>
            {TitleView ? (
              TitleView(item)
            ) : (
              <Text
                style={[
                  TEXT_START,
                  mergedCallLogsStyle.itemStyle.titleTextStyle,
                  callStatus === "missed"
                    ? mergedCallLogsStyle.itemStyle.missedCallTitleTextStyle
                    : {},
                ]}
              >
                {stripBidiControls(title)}
              </Text>
            )}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Icon
                name={
                  callStatus === "missed"
                    ? "call-missed-outgoing"
                    : callStatus === "incoming"
                      ? "call-received"
                      : "call-made"
                }
                size={16}
                color={
                  callStatus === "missed"
                    ? mergedCallLogsStyle.itemStyle.missedCallStatusIconStyle.tintColor
                    : callStatus === "incoming"
                      ? mergedCallLogsStyle.itemStyle.incomingCallStatusIconStyle.tintColor
                      : mergedCallLogsStyle.itemStyle.outgoingCallStatusIconStyle.tintColor
                }
                containerStyle={{ marginTop: 2 }}
              />
              {SubtitleView ? (
                SubtitleView(item)
              ) : (
                <Text style={[TEXT_START, mergedCallLogsStyle.itemStyle.subTitleTextStyle]}>
                  {formatDate(
                    item["initiatedAt"] * 1000,
                    datePattern ?? LocalizedDateHelper.patterns.callLogs
                  )}
                </Text>
              )}
            </View>
          </View>
          {TrailingView ? (
            TrailingView(item,onPress)
          ) : (
            <TouchableOpacity
              onPress={() => onPress(item)}
              style={{
                marginStart: "auto",
              }}
            >
              <Icon
                name={item.type === "audio" ? "call" : "videocam"}
                size={24}
                color={mergedCallLogsStyle.itemStyle.callIconStyle.tintColor}
                imageStyle={mergedCallLogsStyle.itemStyle.callIconStyle}
              />
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  /**
   * Renders the error view for the call logs.
   */
  const ErrorStateView = useCallback(() => {
    if (hideError) return null;
    return (
      <ErrorEmptyView
        title={t("OOPS")}
        subTitle={t("SOMETHING_WENT_WRONG")}
        tertiaryTitle={t("WRONG_TEXT_TRY_AGAIN")}
        Icon={
          <Icon
            name='error-state'
            size={theme.spacing.margin.m15 << 1}
            containerStyle={{
              marginBottom: theme.spacing.margin.m5,
            }}
          />
        }
        containerStyle={Style.errorEmptyContainer}
        titleStyle={mergedCallLogsStyle.errorStateStyle?.titleStyle}
        subTitleStyle={mergedCallLogsStyle.errorStateStyle?.subTitleStyle}
        RetryView={<CometChatRetryButton onPress={reloadCallLogs} />}
      />
    );
  }, [theme]);

  /**
   * Renders the empty state view for call logs.
   */
  const EmptyStateView = useCallback(() => {
    if (EmptyView) return <EmptyView />;
    return (
      <ErrorEmptyView
        title={t("NO_CALL_LOGS")}
        subTitle={t("CALL_LOGS_EMPTY_MESSAGE")}
        Icon={
          <Icon
            name='call-fill'
            size={theme.spacing.spacing.s15 << 1}
            color={theme.color.neutral300}
            containerStyle={{
              marginBottom: theme.spacing.spacing.s5,
            }}
          />
        }
        containerStyle={Style.errorEmptyContainer}
        titleStyle={mergedCallLogsStyle.emptyStateStyle?.titleStyle}
        subTitleStyle={mergedCallLogsStyle.emptyStateStyle?.subTitleStyle}
      />
    );
  }, [theme]);

  const renderFooter = useCallback(() => {
    if (listState !== "loading" || !hasMoreData) return null;
    return (
      <View
        style={{
          paddingVertical: 20,
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator size='small' color={theme.color.primary} />
      </View>
    );
  }, [theme, listState]);

  return (
    <LayoutDirectionContext.Provider value={direction}>
    <View
      style={{
        ...directionStyle(direction),
        backgroundColor: theme.color.background1,
        height: "100%",
        width: "100%",
      }}
    >
      <>
        {/* Header with optional back button and app bar options */}
        {!hideHeader && (
          <View
            style={[
              Style.row,
              Style.headerStyle,
              {
                padding: theme.spacing.spacing.s4,
                borderBottomWidth: 1,
                borderBottomColor: theme.color.borderLight,
                ...mergedCallLogsStyle.titleSeparatorStyle,
              },
            ]}
          >
            <View style={Style.row}>
              {showBackButton ? (
                <TouchableOpacity style={Style.imageStyle} onPress={onBack}>
                  <Image
                    source={BackIcon}
                    style={[Style.imageStyle, { tintColor: theme.color.iconPrimary }]}
                  />
                </TouchableOpacity>
              ) : null}
              <Text style={mergedCallLogsStyle.titleTextStyle}>{t("CALLS")}</Text>
            </View>
            <View style={Style.row}>{AppBarOptions && <AppBarOptions />}</View>
          </View>
        )}

        {/* Render call logs based on state */}
        {listState === "loading" && list.length === 0 ? (
          !hideLoadingState ? (
            LoadingView ? (
              <LoadingView />
            ) : (
              <Skeleton style={mergedCallLogsStyle.skeletonStyle} />
            )
          ) : (
            <View />
          )
        ) : listState === "error" && list.length === 0 ? (
          <ErrorStateView />
        ) : list.length === 0 ? (
          <EmptyStateView />
        ) : (
          <FlatList
            data={list}
            keyExtractor={(item, index) => item.sessionId + "_" + index}
            extraData={{ list, listState }}
            renderItem={_render}
            onEndReached={() => fetchCallLogs(true)}
            ListFooterComponent={renderFooter}
          />
        )}
      </>
      {/* Outgoing call screen */}
      {showOutgoingCallScreen && (
        <CometChatOutgoingCall
          call={outGoingCall.current}
          onEndCallButtonPressed={(call) => cancelOutgoingCall(call)}
          {...outgoingCallConfiguration}
        />
      )}

      {/* Tooltip menu for calls (on default long-press) */}
      {selectedCall && tooltipVisible && (
        <View
          style={{
            position: "absolute",
            top: tooltipPosition.current.pageY,
            left: tooltipPosition.current.pageX,
            zIndex: 9999,
          }}
        >
          <CometChatTooltipMenu
            visible={tooltipVisible}
            onClose={() => setTooltipVisible(false)}
            onDismiss={() => setTooltipVisible(false)}
            event={{
              nativeEvent: tooltipPosition.current,
            }}
            menuItems={buildMenuItems(selectedCall).map((menuItem) => ({
              text: menuItem.text,
              onPress: () => {
                menuItem.onPress();
                setTooltipVisible(false);
              },
              textColor: menuItem.textStyle?.color,
              iconColor: menuItem.iconStyle?.tintColor,
              disabled: menuItem.disabled,
            }))}
          />
        </View>
      )}
      {/* End tooltip menu */}
    </View>
    </LayoutDirectionContext.Provider>
  );
};
