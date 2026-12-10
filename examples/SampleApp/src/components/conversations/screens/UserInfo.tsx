import React, {useState, useEffect, FC} from 'react';
import {View, Text, TouchableOpacity, BackHandler} from 'react-native';
import {
  CometChatAvatar,
  useTheme,
  CometChatUIEventHandler,
  CometChatConversationEvents,
  CometChatConfirmDialog,
  useCometChatTranslation,
  getLastSeenTime,
} from '@cometchat/chat-uikit-react-native';
import {Icon} from '@cometchat/chat-uikit-react-native';
import {CometChat} from '@cometchat/chat-sdk-react-native';
import {UserStatusConstants} from '@cometchat/chat-uikit-react-native/src/shared/constants/UIKitConstants';
import { blockUser, unblock } from '../../../utils/helper';
import {styles} from './UserInfoStyles';
import ArrowBack from '../../../assets/icons/ArrowBack';
import Block from '../../../assets/icons/Block';
import Delete from '../../../assets/icons/Delete';
import {StackNavigationProp, StackScreenProps} from '@react-navigation/stack';
import {
  RootStackParamList,
} from '../../../navigation/types';
import {useFocusEffect} from '@react-navigation/native';


type ScreenProps = StackScreenProps<RootStackParamList, 'UserInfo'>;
type NavigationProps = StackNavigationProp<RootStackParamList, 'UserInfo'>;
type Props = ScreenProps & {navigation: NavigationProps};

const UserInfo: FC<Props> = ({route, navigation}) => {
  const {user} = route.params;
  const theme = useTheme();
  const {t}= useCometChatTranslation()
  const [userObj, setUserObj] = useState<CometChat.User>(user);
  /** STATES **/
  const [blocked, setBlocked] = useState<boolean>(false);

  // separate modal states
  const [isBlockModalOpen, setBlockModalOpen] = useState(false);
  const [isDeleteModalOpen, setDeleteModalOpen] = useState(false);

  const [userStatus, setUserStatus] = useState(userObj.getStatus());
  const userStatusListenerId = 'user_status_' + new Date().getTime();

  useEffect(() => {
    setUserStatus(userObj.getStatus());
    setBlocked(userObj.getBlockedByMe());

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
      CometChat.removeUserListener(userStatusListenerId);
    };
  }, [userObj]);

  const translations = {
    lastSeen: 'Last seen',
    minutesAgo: (minutes: number) =>
      `${minutes} minute${minutes === 1 ? '' : 's'} ago`,
    hoursAgo: (hours: number) => `${hours} hour${hours === 1 ? '' : 's'} ago`,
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

    </View>
  );
};

export default UserInfo;
