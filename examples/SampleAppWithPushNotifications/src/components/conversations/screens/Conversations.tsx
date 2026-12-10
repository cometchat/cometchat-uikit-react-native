import { CometChatPushNotifications } from '@cometchat/push-notifications-react-native';
import { clearVoipIdentity } from '../../../utils/CometChatPushVoip';
import {CometChat} from '@cometchat/chat-sdk-react-native';
import React, {useCallback, useContext, useRef, useState} from 'react';
import {Alert, TouchableOpacity, View, Platform} from 'react-native';
import {
  Icon,
  CometChatAvatar,
  CometChatConversations,
  CometChatUIKit,
  useCometChatTranslation,
  useTheme,
} from '@cometchat/chat-uikit-react-native';
import {AuthContext} from '../../../navigation/AuthContext';
import {
  useFocusEffect,
  useNavigation,
  CommonActions,
} from '@react-navigation/native';
import {TooltipMenu} from '../../../utils/TooltipMenu';
import {StackNavigationProp} from '@react-navigation/stack';
import {RootStackParamList} from '../../../navigation/types';
import AccountCircle from '../../../assets/icons/AccountCircle';
import AddComment from '../../../assets/icons/AddComment';
import InfoIcon from '../../../assets/icons/InfoIcon';
import {navigate, navigationRef} from '../../../navigation/NavigationService';
import {AppConstants, SCREEN_CONSTANTS} from '../../../utils/AppConstants';
import Builder from '../../../assets/icons/Builder';
import { useConfig, useConfigStore } from '../../../config/store'; // adjust import if needed
import AsyncStorage from '@react-native-async-storage/async-storage';
import Reset from '../../../assets/icons/Reset';
import AiIcon from '../../../assets/icons/AiIcon';
import {
  APP_LANGUAGES,
  DIRECTION_LABEL_KEYS,
  KitDirection,
  RtlSettingsContext,
  languageLabel,
} from '../../../utils/rtlSettings';

type ChatNavigationProp = StackNavigationProp<
  RootStackParamList,
  'Conversation'
>;

const Conversations: React.FC<{}> = ({}) => {
  const theme = useTheme();
  const {setIsLoggedIn: setLogout} = useContext(AuthContext);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const tooltipPositon = React.useRef({pageX: 0, pageY: 0});
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const selectedConversation = useRef<CometChat.Conversation | null>(null);
  const navigation = useNavigation<ChatNavigationProp>();
  const avatarContainerRef = useRef<React.ComponentRef<typeof View>>(null);
  const loggedInUser = useRef<CometChat.User>(
    CometChatUIKit.loggedInUser,
  ).current;
  const { t } = useCometChatTranslation();
  const rtl = useContext(RtlSettingsContext);
  // Native three-way choosers for the two RTL switches (Language, Kit direction).
  const chooseLanguage = () =>
    Alert.alert(
      t('APP_LANGUAGE'),
      t('APP_LANGUAGE_CHOOSER_MESSAGE'),
      APP_LANGUAGES.map(l => ({
        text: languageLabel(l, t),
        onPress: () => rtl.chooseLanguage(l),
      })),
    );
  const chooseKitDirection = () =>
    Alert.alert(
      t('APP_KIT_DIRECTION'),
      t('APP_KIT_DIRECTION_CHOOSER_MESSAGE'),
      (Object.keys(DIRECTION_LABEL_KEYS) as KitDirection[]).map(d => ({
        text: t(DIRECTION_LABEL_KEYS[d]),
        onPress: () => rtl.chooseKitDirection(d),
      })),
    );

  const [isConfigUpdated, setIsConfigUpdated] = useState(false);
  const messageDeliveryAndReadReceipts = useConfig(
        (state) => state.settings.chatFeatures.coreMessagingExperience.messageDeliveryAndReadReceipts
  );

  useFocusEffect(
    useCallback(() => {
      // Check config updated flag
      AsyncStorage.getItem('@config_updated').then(val => {
        setIsConfigUpdated(val === 'true');
      });
      return () => {
        setTooltipVisible(false);
      };
    }, []),
  );

  const handleResetConfig = async () => {
    useConfigStore.getState().resetConfig();
    await AsyncStorage.removeItem('@config_updated');
    setIsConfigUpdated(false);
  };
  const userAndFriendsPresence = useConfig(
      (state) => state.settings.chatFeatures.coreMessagingExperience.userAndFriendsPresence
    );

  const openMessagesFor = (item: CometChat.Conversation) => {
    // Determine if it's a user or group conversation
    const isUser = item.getConversationType() === 'user';
    const isGroup = item.getConversationType() === 'group';

    // Navigate to Messages with appropriate params
    navigation.navigate('Messages', {
      user: isUser ? (item.getConversationWith() as CometChat.User) : undefined,
      group: isGroup
        ? (item.getConversationWith() as CometChat.Group)
        : undefined,
    });
  };

  const _conversationsConfig = {
    onItemPress: openMessagesFor,
    onError: (err: any) => {
      console.log('ERROR IN CONVO: ', err);
    },
  };

  const handleAvatarPress = () => {
    try {
      if (avatarContainerRef.current) {
        avatarContainerRef.current.measureInWindow((x, y, height) => {
          // Set tooltip position 10px below the avatar
          tooltipPositon.current = {pageX: x, pageY: y + height};
        });
        selectedConversation.current = null;
        setTooltipVisible(true);
      }
    } catch (error) {
      console.error('Error while handling avatar press:', error);
    }
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);

    // Step 1: Unregister the push token BEFORE logout. unregisterPushToken needs the
    // session: run after logout it is rejected (no authToken), the device stays
    // registered, and the logged-out user keeps receiving notifications.
    try {
      await CometChatPushNotifications.unregister();
      // Forget this device's call identity too, alongside the core's unregister().
      clearVoipIdentity();
    } catch (error) {
      console.error('Failed to unregister push token:', error);
      setIsLoggingOut(false);
      // Don't log out while this device would still receive the user's pushes, but say
      // so: otherwise the Logout button just seems to do nothing.
      Alert.alert(t('APP_LOGOUT_FAILED_TITLE'), t('APP_CHECK_CONNECTION_MESSAGE'), [
        { text: t('APP_OK') },
      ]);
      return;
    }

    // Step 2: Logout from CometChat
    try {
      await CometChatUIKit.logout();
    } catch (error) {
      console.error('CometChat logout failed:', error);
      setIsLoggingOut(false);
      return; // Exit if CometChat logout fails
    }

    // Badge/notification cleanup on logout is handled natively by
    // @cometchat/push-notifications-react-native.

    // If all operations succeed, navigate to the LoginScreen
    setIsLoggingOut(false);
    setLogout(false);
    navigationRef.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'SampleUser' }],
      }),
    );
  };

  const NewConversation = () => {
    return (
      <View ref={avatarContainerRef}>
        <TouchableOpacity
          onPress={() => {
            handleAvatarPress();
          }}>
          <CometChatAvatar
            style={{
              containerStyle: {
                height: 40,
                width: 40,
                justifyContent: 'center',
                alignItems: 'center',
                overflow: 'hidden',
              },
              textStyle: {
                fontSize: 22,
                lineHeight: 28,
                textAlign: 'center',
              },
            }}
            image={
              loggedInUser?.getAvatar()
                ? {uri: loggedInUser?.getAvatar()}
                : undefined
            }
            name={loggedInUser?.getName() ?? ''}
          />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={{flex: 1}}>
      <View style={{flex: 1}}>
        <CometChatConversations
          {..._conversationsConfig}
          AppBarOptions={NewConversation}
          selectionMode="none"
          showSearchBar={true}
          onSearchBarClicked={() => {
            navigate(SCREEN_CONSTANTS.SEARCH_MESSAGES);
          }}
          usersStatusVisibility={userAndFriendsPresence}
          receiptsVisibility={messageDeliveryAndReadReceipts}
        />
      </View>

      {/* TooltipMenu is a Modal: it opens its own window and places the menu from `event`.
          No positioned wrapper here: one stayed in the tree over the header avatar (at 0,0
          after the stack remounts on a Kit-direction change) and took its taps on iOS. */}
      <TooltipMenu
        visible={tooltipVisible}
        onClose={() => {
          setTooltipVisible(false);
        }}
        onDismiss={() => {
          setTooltipVisible(false);
        }}
        event={{
          nativeEvent: tooltipPositon.current,
        }}
        menuItems={[
          {
            text: t('CREATE_CONVERSATION'),
            onPress: () => {
              navigation.navigate('CreateConversation');
            },
            icon: (
              <AddComment
                height={24}
                width={24}
                color={theme.color.textPrimary}></AddComment>
            ),
            textColor: theme.color.textPrimary,
            iconColor: theme.color.textPrimary,
          },
          {
            text: t('AI_ASSISTANTS'),
            onPress: () => {
              navigation.navigate(SCREEN_CONSTANTS.AI_AGENTS);
            },
            icon: (
              <AiIcon
                height={24}
                width={24}
                color={theme.color.textPrimary}></AiIcon>
            ),
            textColor: theme.color.textPrimary,
            iconColor: theme.color.textPrimary,
          },
          {
            text: t('SAVED_MESSAGES'),
            onPress: () => {
              setTooltipVisible(false);
              navigation.navigate(SCREEN_CONSTANTS.SAVED_MESSAGES);
            },
            icon: (
              <Icon
                name='bookmark'
                height={24}
                width={24}
                color={theme.color.textPrimary}
              />
            ),
            textColor: theme.color.textPrimary,
            iconColor: theme.color.textPrimary,
          },
          {
            text: loggedInUser?.getName() || t('APP_USER'),
            onPress: () => {
              setTooltipVisible(false);
            },
            icon: (
              <AccountCircle
                height={24}
                width={24}
                color={theme.color.textPrimary}></AccountCircle>
            ),
            textColor: theme.color.textPrimary,
            iconColor: theme.color.textPrimary,
          },
          {
            text: t('APP_LANGUAGE_MENU_ITEM').replace('{language}', languageLabel(rtl.language, t)),
            onPress: () => {
              setTooltipVisible(false);
              chooseLanguage();
            },
            icon: <Icon name='translate' size={24} height={24} width={24} color={theme.color.textPrimary} />,
          },
          {
            text: t('APP_KIT_DIRECTION_MENU_ITEM').replace(
              '{direction}',
              t(DIRECTION_LABEL_KEYS[rtl.kitDirection]),
            ),
            onPress: () => {
              setTooltipVisible(false);
              chooseKitDirection();
            },
            icon: <Icon name='format-list-bulleted' size={24} height={24} width={24} color={theme.color.textPrimary} />,
          },
          {
            text: t('LOGOUT'),
            onPress: () => {
              handleLogout();
            },
            // The kit's named icon: logout is directional and mirrors in RTL by itself.
            icon: <Icon name='logout' size={24} height={24} width={24} color={theme.color.error} />,
            textColor: theme.color.error,
            iconColor: theme.color.error,
          },
          {
            // Version digits stay 0-9: a version is an identifier, not a count.
            text: t('APP_VERSION').replace('{version}', AppConstants.versionNumber.replace(/^V/i, '')),
            onPress: () => {},
            icon: (
              <InfoIcon
                height={24}
                width={24}
                color={theme.color.textPrimary}></InfoIcon>
            ),
          },
          isConfigUpdated
            ? {
              text: t('APP_RESET_TO_DEFAULT'),
              onPress: handleResetConfig,
              icon: (
                <Reset
                  height={24}
                  width={24}
                  color={theme.color.textPrimary}
                />
              ),
              textColor: theme.color.textPrimary,
              iconColor: theme.color.textPrimary,
            }
            : {
              text: t('APP_BUILDER_LIVE_PREVIEW'),
              onPress: () => {
                navigation.navigate(SCREEN_CONSTANTS.QR_SCREEN);
              },
              icon: (
                <Builder
                  height={24}
                  width={24}
                  color={theme.color.textPrimary}
                />
              ),
              textColor: theme.color.textPrimary,
              iconColor: theme.color.textPrimary,
            },
        ]}
      />
    </View>
  );
};

export default Conversations;
