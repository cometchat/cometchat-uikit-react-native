import './gesture-handler';
import React, { useState, useEffect, useMemo } from 'react';
import {
  Platform,
  View,
  PlatformColor,
  AppState,
  AppStateStatus,
  Linking,
} from 'react-native';
import {
  CometChatI18nProvider,
  CometChatTheme,
  CometChatThemeProvider,
  CometChatUIEventHandler,
  CometChatUIKit,
  UIKitSettings,
  useTheme,
} from '@cometchat/chat-uikit-react-native';

import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { CometChat } from '@cometchat/chat-sdk-react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import RootStackNavigator from './src/navigation/RootStackNavigator';
import {
  AppLanguage,
  KitDirection,
  RtlSettingsContext,
  getAppLanguage,
  getKitDirection,
  setAppLanguage,
  setKitDirection,
} from './src/utils/rtlSettings';
import { appTranslations } from './src/utils/appTranslations';
import { AppConstants } from './src/utils/AppConstants';
import { setupVoipOnLogin } from './src/utils/CometChatPushVoip';
import { setupNotificationSyncOnLogin } from './src/utils/CometChatNotificationSync';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useConfig } from './src/config/store';
import { DeepPartial } from '@cometchat/chat-uikit-react-native/src/shared/helper/types';
import { createTypography } from './src/utils/themeTypography';

// Listener ID for registering and removing CometChat listeners.
const listenerId = 'app';

const App = (): React.ReactElement => {
  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userLoggedIn, setUserLoggedIn] = useState(false);
  const [hasValidAppCredentials, setHasValidAppCredentials] = useState(false);
  // The sample app's Language and Kit direction switches (RTL).
  const [language, setLanguage] = useState<AppLanguage>('auto');
  const [kitDirection, setKitDirectionState] = useState<KitDirection>('auto');
  // Bumped on a kit-direction change: the setting applies to components created afterwards, so
  // the screens are recreated (no app reload).
  const [screensKey, setScreensKey] = useState(0);
  const rtlSettings = useMemo(
    () => ({
      language,
      kitDirection,
      chooseLanguage: (next: AppLanguage) => setAppLanguage(next, setLanguage),
      chooseKitDirection: (next: KitDirection) =>
        setKitDirection(next).then(() => {
          setKitDirectionState(next);
          setScreensKey(k => k + 1);
        }),
    }),
    [language, kitDirection],
  );
  const styleConfig = useConfig(state => state?.settings?.style);

  const theme : { light:  DeepPartial<CometChatTheme>; dark: DeepPartial<CometChatTheme> } = {
  light: {
    color: {
      primary: styleConfig.color.brandColor,
      textPrimary: styleConfig.color.primaryTextLight,
      textSecondary: styleConfig.color.secondaryTextLight,
    },
    typography: createTypography(styleConfig.typography.font),
  },
  dark: {
    color: {
      primary: styleConfig.color.brandColor,
      textPrimary: styleConfig.color.primaryTextDark,
      textSecondary: styleConfig.color.secondaryTextDark,
    },
    typography: createTypography(styleConfig.typography.font),
  },
};

  /**
   * Initialize CometChat UIKit and configure Google Sign-In.
   * Retrieves credentials from AsyncStorage and uses fallback constants if needed.
   */
  useEffect(() => {
    async function init() {
      try {
        // Retrieve stored app credentials or default to an empty object.
        const AppData = (await AsyncStorage.getItem('appCredentials')) || '{}';
        const storedCredentials = JSON.parse(AppData);

        // Determine the final credentials (from AsyncStorage or AppConstants).
        const finalAppId = storedCredentials.appId || AppConstants.appId;
        const finalAuthKey = storedCredentials.authKey || AppConstants.authKey;
        const finalRegion = storedCredentials.region || AppConstants.region;

        // Set hasValidAppCredentials based on whether all values are available.
        if (finalAppId && finalAuthKey && finalRegion) {
          setHasValidAppCredentials(true);
        } else {
          setHasValidAppCredentials(false);
        }

        await CometChatUIKit.init({
          appId: finalAppId,
          authKey: finalAuthKey,
          region: finalRegion,
          // The sample app's Kit direction setting; 'auto' follows the app.
          layoutDirection: await getKitDirection(),
          subscriptionType: CometChat.AppSettings
            .SUBSCRIPTION_TYPE_ALL_USERS as UIKitSettings['subscriptionType'],
          // Offline support is on in the sample app (see AppConstants.offlineEnabled).
          offline: AppConstants.offlineEnabled ? true : undefined,
        });

        setLanguage(await getAppLanguage());
        setKitDirectionState(await getKitDirection());

        // If a user is already logged in, update the state.
        const loggedInUser = CometChatUIKit.loggedInUser;
        if (loggedInUser) {
          setIsLoggedIn(true);
        }

      } catch (error) {
        console.log('Error during initialization', error);
      } finally {
        // Mark initialization as complete.
        setIsInitializing(false);
      }
    }
    init();
  }, []);

  /**
   * Monitor app state changes to verify the logged-in status when the app
   * becomes active.
   */
  useEffect(() => {
    const handleAppStateChange = async (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        try {
          // Verify if there is a valid logged-in user.
          const chatUser = await CometChat.getLoggedinUser();
          setIsLoggedIn(!!chatUser);
        } catch (error) {
          console.log('Error verifying CometChat user on resume:', error);
        }
      }
    };
    const subscription = AppState.addEventListener(
      'change',
      handleAppStateChange,
    );
    return () => subscription.remove();
  }, []);

  /**
   * Attach CometChat login listener to handle login and logout events.
   * Updates user login status accordingly.
   */
  useEffect(() => {
    CometChat.addLoginListener(
      listenerId,
      new CometChat.LoginListener({
        loginSuccess: () => {
          setUserLoggedIn(true);
        },
        loginFailure: (e: CometChat.CometChatException) => {
          console.log('LoginListener :: loginFailure', e.message);
        },
        logoutSuccess: () => {
          setUserLoggedIn(false);
          // Also clear the restored-session flag so the push effect below cleans up.
          // (The push token is unregistered BEFORE logout, in Conversations handleLogout —
          // unregisterPushToken needs the session, so it cannot run from here.)
          setIsLoggedIn(false);
        },
        logoutFailure: (e: CometChat.CometChatException) => {
          console.log('LoginListener :: logoutFailure', e.message);
        },
      }),
    );

    // Clean up the login listener on component unmount.
    return () => {
      CometChat.removeLoginListener(listenerId);
    };
  }, []);

  /**
   * Push and calling, for as long as someone is logged in — a fresh login OR a restored
   * session. The cleanup removes the handlers on logout, so a later login never doubles them.
   * Incoming calls ring through the push packages (CallKit on iOS, the call screen on
   * Android), not through an in-app listener.
   */
  const pushActive = isLoggedIn || userLoggedIn;
  useEffect(() => {
    if (!pushActive) return;
    return setupVoipOnLogin();
  }, [pushActive]);

  // Edits and deletes never arrive as a push, so a notification already on screen would keep
  // the original text. Same lifetime as the push wiring above.
  useEffect(() => {
    if (!pushActive) return;
    return setupNotificationSyncOnLogin();
  }, [pushActive]);

  // Card Messages — single app-level dispatcher for card element actions.
  // The UI Kit forwards only the raw action; behavior lives here.
  useEffect(() => {
    const cardActionListenerId = 'cardAction_app';
    CometChatUIEventHandler.addUIListener(cardActionListenerId, {
      ccCardActionClicked: (event: { message: any; action: any }) => {
        const action = event?.action;
        if (!action) return;
        const actionType = action?.type ?? action?.action ?? '';
        switch (actionType) {
          case 'openUrl':
            if (action.url) {
              Linking.openURL(action.url).catch(() => {});
            }
            break;
          case 'copyToClipboard':
            if (action.value || action.text) {
              Clipboard.setString(action.value ?? action.text);
            }
            break;
          case 'downloadFile':
            if (action.url) {
              Linking.openURL(action.url).catch(() => {});
            }
            break;
          default:
            break;
        }
      },
    });
    return () => {
      CometChatUIEventHandler.removeUIListener(cardActionListenerId);
    };
  }, []);

  // Show a blank/splash screen while the app is initializing.
  if (isInitializing) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: Platform.select({
            ios: PlatformColor('systemBackgroundColor'),
            android: PlatformColor('?android:attr/colorBackground'),
          }),
        }}
      />
    );
  }

  // Once initialization is complete, render the main app UI.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <CometChatThemeProvider theme={theme}>
        <RtlSettingsContext.Provider value={rtlSettings}>
        {/* 'auto' = device language. */}
        <CometChatI18nProvider
          selectedLanguage={language === 'auto' ? undefined : language}
          translations={appTranslations}>
          <ThemedSafeArea>
            {/* Render the main navigation stack, passing the login status as a prop */}
            <RootStackNavigator
              key={screensKey}
              isLoggedIn={isLoggedIn}
              hasValidAppCredentials={hasValidAppCredentials}
            />
          </ThemedSafeArea>
        </CometChatI18nProvider>
        </RtlSettingsContext.Provider>
      </CometChatThemeProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
};

/**
 * Paints the status- and navigation-bar insets with the theme background. Android is
 * edge-to-edge since RN 0.87 / targetSdk 36 (StatusBar `backgroundColor` is gone and
 * windowOptOutEdgeToEdgeEnforcement is ignored), so without this the insets showed the
 * native window background — light even in dark mode, hiding the light status-bar icons.
 */
const ThemedSafeArea = ({children}: {children: React.ReactNode}) => {
  const theme = useTheme();
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{flex: 1, backgroundColor: theme.color.background1}}>
      {children}
    </SafeAreaView>
  );
};

export default App;