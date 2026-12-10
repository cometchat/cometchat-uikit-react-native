import React, {useState, useEffect, useRef, FC} from 'react';
import {View, Text, TouchableOpacity, BackHandler} from 'react-native';
import {
  CometChatAvatar,
  useTheme,
  CometChatUIEventHandler,
  CallUIEvents,
  CometChatConversationEvents,
  CometChatConfirmDialog,
  CometChatOutgoingCall,
  useCometChatTranslation,
  getLastSeenTime,
  CallInitiationUtils,
} from '@cometchat/chat-uikit-react-native';
import {Icon} from '@cometchat/chat-uikit-react-native';
import {CometChat} from '@cometchat/chat-sdk-react-native';
import {CometChatCalls} from '@cometchat/calls-sdk-react-native';
import {permissionUtil} from '@cometchat/chat-uikit-react-native/src/shared/utils/PermissionUtil';
import {CallTypeConstants, UserStatusConstants} from '@cometchat/chat-uikit-react-native/src/shared/constants/UIKitConstants';
import { blockUser, unblock } from '../../../utils/helper';
import {styles} from './UserInfoStyles';
import ArrowBack from '../../../assets/icons/ArrowBack';
import Block from '../../../assets/icons/Block';
import Delete from '../../../assets/icons/Delete';
import Videocam from '../../../assets/icons/VideoCam';
import Call from '../../../assets/icons/Call';
import {StackNavigationProp, StackScreenProps} from '@react-navigation/stack';
import {
  RootStackParamList,
} from '../../../navigation/types';
import {useFocusEffect} from '@react-navigation/native';
import { useConfig } from '../../../config/store';


type ScreenProps = StackScreenProps<RootStackParamList, 'UserInfo'>;
type NavigationProps = StackNavigationProp<RootStackParamList, 'UserInfo'>;
type Props = ScreenProps & {navigation: NavigationProps};

const UserInfo: FC<Props> = ({route, navigation}) => {
  const {user} = route.params;
  const theme = useTheme();
  const {t}= useCometChatTranslation()
  const [userObj, setUserObj] = useState<CometChat.User>(user);
  /** STATES **/
  const [disableButton, setDisableButton] = useState<boolean>(false);
  const [blocked, setBlocked] = useState<boolean>(false);

  // separate modal states
  const [isBlockModalOpen, setBlockModalOpen] = useState(false);
  const [isDeleteModalOpen, setDeleteModalOpen] = useState(false);

  const [userStatus, setUserStatus] = useState(userObj.getStatus());
  const listenerId = useRef<string>('CallListener_' + Date.now());
  const userStatusListenerId = 'user_status_' + new Date().getTime();

  const [callObj, setCallObj] = useState<CometChat.Call>();
  /** True while initiateCall is in flight, so a double tap cannot place two calls. */
  const placingCall = useRef(false);

  const callType = useRef<string | undefined>(undefined);
  const oneOnOneVoiceCalling = useConfig(
    (state) => state.settings.callFeatures.voiceAndVideoCalling.oneOnOneVoiceCalling
  );
  const oneOnOneVideoCalling = useConfig(
    (state) => state.settings.callFeatures.voiceAndVideoCalling.oneOnOneVideoCalling
  );

  useEffect(() => {
    setUserStatus(userObj.getStatus());
    setBlocked(userObj.getBlockedByMe());

    // No Chat SDK CallListener: the call is placed through the Calls SDK, which the Chat SDK's
    // call listener knows nothing about. The Kit's own call screens report the outcome as UI
    // events instead — CometChatOutgoingCall emits ccCallRejected when the callee declines and
    // ccCallEnded when the call ends or rings out — so these two handlers are the whole of it,
    // exactly as in CometChatCallButtons. A merely ringing INCOMING call no longer disables the
    // buttons; the busy gate in makeCall only refuses while a call is joining or joined.
    CometChatUIEventHandler.addCallListener(listenerId.current, {
      ccCallRejected: () => {
        setDisableButton(false);
        setCallObj(undefined);
      },
      ccCallEnded: () => {
        setDisableButton(false);
        setCallObj(undefined);
      },
    });

    CometChat.addUserListener(
      userStatusListenerId,
      new CometChat.UserListener({
        onUserOnline: (onlineUser: CometChat.User) => {
          if (onlineUser.getUid() === userObj.getUid()) {
            setUserObj(onlineUser);
            setUserStatus(onlineUser.getStatus());
          }
        },
        onUserOffline: (offlineUser: CometChat.User) => {
          if (offlineUser.getUid() === userObj.getUid()) {
            setUserObj(offlineUser);
            setUserStatus(offlineUser.getStatus());
          }
        },
      }),
    );

    return () => {
      CometChatUIEventHandler.removeCallListener(listenerId.current);
      CometChat.removeUserListener(userStatusListenerId);
    };
  }, [userObj]);

  const translations = {
    lastSeen: 'Last seen',
    minutesAgo: (minutes: number) =>
      `${minutes} minute${minutes === 1 ? '' : 's'} ago`,
    hoursAgo: (hours: number) => `${hours} hour${hours === 1 ? '' : 's'} ago`,
  };

  const makeVoiceCall = async (): Promise<void> => {
    if (disableButton) return;
    if (!(await permissionUtil.startResourceBasedTask(['mic']))) return;
    callType.current = CallTypeConstants.audio;
    await makeCall(CallTypeConstants.audio);
  };

  const makeVideoCall = async (): Promise<void> => {
    if (disableButton) return;
    if (!(await permissionUtil.startResourceBasedTask(['mic', 'camera'])))
      return;
    callType.current = CallTypeConstants.video;
    await makeCall(CallTypeConstants.video);
  };

  /**
   * Place the call through the Kit's `CallInitiationUtils.initiateCall` — the same helper
   * CometChatCallButtons and CometChatCallLogs use.
   *
   * This screen keeps its own labelled action boxes, so it does not render CometChatCallButtons
   * (as the native sample apps' user-details screens keep theirs and call the Android kit's
   * `CallInitiationUtils.initiateUserCall`). The helper owns what a copy here would have to keep
   * in step by hand: the `sessionSettings` the caller's session is prepared with (`sessionType`,
   * and `isPeerCall` for a 1:1), the `result.error` check, and building the CometChat.Call the
   * outgoing screen and the ccOutgoingCall event expect. It never rejects.
   */
  const makeCall = async (type: string): Promise<void> => {
    if (type !== CallTypeConstants.audio && type !== CallTypeConstants.video) return;
    const receiverID = userObj.getUid();
    const receiverType = CometChat.RECEIVER_TYPE.USER;
    if (!receiverID || placingCall.current) return;

    // The Kit's busy gate: only a session that is joining or joined counts. A merely prepared
    // one — an incoming ring, or a previous call's prepare — must not block a new call.
    const state = CometChatCalls.getActiveSession()?.getSessionState();
    if (state === 'joining' || state === 'joined') {
      console.log('[UserInfo] already on a call; not placing another');
      return;
    }

    placingCall.current = true;
    try {
      const outcome = await CallInitiationUtils.initiateCall({
        receiverId: receiverID,
        receiverType,
        callType: type,
        receiver: userObj,
      });
      if (outcome.kind === 'failed') {
        console.log('Call initialization failed with exception:', outcome.error);
        CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallFailed, {
          call: outcome.call,
        });
        return;
      }
      setCallObj(outcome.call);
      setDisableButton(true);
      CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccOutgoingCall, {
        call: outcome.call,
      });
    } finally {
      placingCall.current = false;
    }
  };

  /**
   * Withdraw the call this screen placed — the hang-up on the outgoing call screen. Same shape
   * as CometChatCallButtons' cancelOutgoingCall:
   * - The screen is dismissed FIRST, locally: ccCallRejected is emitted here and its handler
   *   above clears the call. Hanging up must not wait on, or depend on, a network request.
   * - The cancel goes through `CallInitiationUtils.endCall`, never a bare
   *   `CometChatCalls.endCall`: that one finds the caller's prepared session, announces into the
   *   room and returns success WITHOUT making its request, so the callee's phone rings on.
   */
  const cancelOutgoingCall = (call?: CometChat.Call) => {
    const sessionId = call?.getSessionId?.();
    try {
      call?.setStatus?.(CometChat.CALL_STATUS.CANCELLED);
    } catch {
      // Not a Call model; nothing local depends on the status.
    }
    CometChatUIEventHandler.emitCallEvent(CallUIEvents.ccCallRejected, {call});
    if (!sessionId) return;
    // Never rejects: a failure comes back as `error` on the result.
    CallInitiationUtils.endCall(sessionId, 'cancelled').then(result => {
      if (result?.error) {
        console.log('[UserInfo] endCall(cancelled) failed', result.error);
      }
    });
  };

  /** BLOCK/UNBLOCK LOGIC **/
  const handleBlockUnblockConfirm = () => {
    setBlockModalOpen(false); // close the dialog
    if (blocked) {
      // user is already blocked by me -> now unblocking
      unblock(userObj.getUid(), userObj, setBlocked, setUserObj);
    } else {
      // user is not blocked -> blocking user
      blockUser(userObj.getUid(), userObj, setBlocked);
    }
  };

  /** DELETE CONVERSATION LOGIC **/
  const handleDeleteConversationConfirm = () => {
    setDeleteModalOpen(false); // close the dialog
    if (userObj) {
      CometChat.getConversation(userObj.getUid(), 'user')
        .then(conversation => {
          CometChat.deleteConversation(userObj.getUid(), 'user')
            .then(deletedConversation => {
              console.log(deletedConversation);
              CometChatUIEventHandler.emitConversationEvent(
                CometChatConversationEvents.ccConversationDeleted,
                {conversation: conversation},
              );
              navigation.pop(2);
            })
            .catch(error => {
              console.log('Error while deleting conversation:', error);
            });
        })
        .catch(error => {
          console.log('Error while deleting conversation:', error);
        });
    }
  };


  useFocusEffect(
    React.useCallback(() => {
      const onBackPress = () => {
        // Navigate back to message screen (same as your onPress handler)
        navigation.goBack();
        return true; // Prevent default back behavior
      };

      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        onBackPress,
      );

      return () => subscription.remove();
    }, [navigation]),
  );

  return (
    <View style={{flex: 1, backgroundColor: theme.color.background1}}>
      {/* Header */}
      <View style={styles.headerContainer}>
        <TouchableOpacity
          style={styles.backButtonContainer}
          onPress={() => navigation.goBack()}>
          <Icon
            icon={
              <ArrowBack
                color={theme.color.iconPrimary}
                height={24}
                width={24}
              />
            }
          />
        </TouchableOpacity>
        <Text
          style={[
            theme.typography.heading1.bold,
            styles.smallPaddingLeft,
            {color: theme.color.textPrimary},
          ]}>
          {t('USER_INFO')}
        </Text>
      </View>

      {/* User Information Section */}
      <View
        style={[styles.profileCard, {borderColor: theme.color.borderLight}]}>
        <View style={styles.profileInfo}>
          <CometChatAvatar
            style={{
              containerStyle: styles.avatarContainer,
              textStyle: styles.avatarText,
              imageStyle: styles.avatarImage,
            }}
            image={
              userObj?.getAvatar() ? {uri: userObj.getAvatar()} : undefined
            }
            name={userObj?.getName() ?? ''}
          />
          <Text
            style={[
              theme.typography.heading3.medium,
              styles.mt10Centered,
              {color: theme.color.textPrimary},
            ]}>
            {userObj?.getName()}
          </Text>
          <Text
            style={[
              theme.typography.caption1.medium,
              styles.mt5Centered,
              {color: theme.color.textSecondary},
            ]}>
            {userObj &&
              !(userObj.getBlockedByMe() || userObj.getHasBlockedMe()) &&
              (userStatus === UserStatusConstants.online
                ? t('ONLINE')
                : getLastSeenTime(userObj.getLastActiveAt()))}
          </Text>
        </View>

        {/* Action Boxes */}
        {(oneOnOneVoiceCalling || oneOnOneVideoCalling) && (
          <View style={styles.actionsRow}>
            {oneOnOneVoiceCalling && (
              <TouchableOpacity
                style={[
                  styles.callActionButton,
                  {borderColor: theme.color.borderDefault},
                ]}
                onPress={makeVoiceCall}>
                <Icon
                  icon={<Call color={theme.color.primary} height={24} width={24} />}
                />
                <Text
                  style={[
                    theme.typography.caption1.regular,
                    styles.mt5Centered,
                    { color: theme.color.textSecondary },
                  ]}>
                  {t('AUDIO_CALL')}
                </Text>
              </TouchableOpacity>
            )}

            {oneOnOneVideoCalling && (
              <TouchableOpacity
                style={[
                  styles.callActionButton,
                  {borderColor: theme.color.borderDefault},
                ]}
                onPress={makeVideoCall}>
                <Icon
                  icon={
                    <Videocam color={theme.color.primary} height={24} width={24} />
                  }
                />
                <Text
                  style={[
                    theme.typography.caption1.regular,
                    styles.mt5Centered,
                    { color: theme.color.textSecondary },
                  ]}>
                  {t('VIDEO_CALL')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* Block/Unblock and Delete Chat Buttons */}
      <View style={styles.optionsContainer}>
        <View style={styles.optionRow}>
          <TouchableOpacity
            onPress={() => setBlockModalOpen(true)}
            style={styles.backButtonContainer}>
            <Icon
              icon={<Block color={theme.color.error} height={24} width={24} />}
            />
            <Text
              style={[
                theme.typography.heading4.regular,
                styles.ml5,
                {color: theme.color.error},
              ]}>
              {blocked ? t('UNBLOCK') : t('BLOCK')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* DELETE CHAT */}
        <View style={styles.optionRow}>
          <TouchableOpacity
            onPress={() => setDeleteModalOpen(true)}
            style={styles.backButtonContainer}>
            <Icon
              icon={<Delete color={theme.color.error} height={24} width={24} />}
            />
            <Text
              style={[
                theme.typography.heading4.regular,
                styles.ml5,
                { color: theme.color.error },
              ]}>
              {t('DELETE_CHAT_TEXT')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* =============== BLOCK/UNBLOCK MODAL =============== */}
      <CometChatConfirmDialog
        isOpen={isBlockModalOpen}
        onCancel={() => setBlockModalOpen(false)}
        onConfirm={handleBlockUnblockConfirm}
        onDismiss={() => console.log('Block/Unblock Modal dismissed')}
        titleText={
          blocked ? t('UNBLOCK_CONTACT') : t('BLOCK_USER')
        }
        messageText={
          blocked ? t('UNBLOCK_SURE') : t('BLOCK_SURE')
        }
        cancelButtonText={t('CANCEL')}
        confirmButtonText={blocked ? t('UNBLOCK') : t('BLOCK')}
        icon={<Block color={theme.color.error} height={45} width={45} />}
      />

      {/* =============== DELETE CHAT MODAL =============== */}
      <CometChatConfirmDialog
        isOpen={isDeleteModalOpen}
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConversationConfirm}
        onDismiss={() => console.log('Delete Modal dismissed')}
        titleText={t('DELETE_CHAT')}
        messageText={t('SURE_TO_DELETE_CHAT')}
        cancelButtonText={t('CANCEL')}
        confirmButtonText={t('DELETE')}
        icon={<Delete color={theme.color.error} height={45} width={45} />}
      />

      {callObj && (
        <CometChatOutgoingCall
          call={callObj}
          onEndCallButtonPressed={call => cancelOutgoingCall(call)}
        />
      )}
    </View>
  );
};

export default UserInfo;
