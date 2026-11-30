import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Image,
  useColorScheme,
  Platform,
  StatusBar,
  Dimensions,
  ScrollView,
  KeyboardAvoidingView,
  BackHandler,
  Keyboard,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CometChatUIKit,
  UIKitSettings,
  useCometChatTranslation,
  useTheme,
} from '@cometchat/chat-uikit-react-native';
import { navigate, navigationRef } from '../../navigation/NavigationService';
import { AppConstants, SCREEN_CONSTANTS } from '../../utils/AppConstants';
import { CometChat } from '@cometchat/chat-sdk-react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHeaderHeight } from '@react-navigation/elements';
import { getKitDirection } from '../../utils/rtlSettings';
import { withReason } from '../../utils/withReason';

const AppCredentials: React.FC = () => {
  const [storedAppId, setStoredAppId] = useState<string>('');
  const [storedAuthKey, setStoredAuthKey] = useState<string>('');
  const [storedRegion, setStoredRegion] = useState<string>('US');

  // These are the *editable* states bound to the TextInput fields
  const [appId, setAppId] = useState<string>('');
  const [authKey, setAuthKey] = useState<string>('');
  const [selectedRegion, setSelectedRegion] = useState<string>('US');

  // Toast state for showing error messages
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const theme = useTheme();
  const { t } = useCometChatTranslation();
  const { width } = Dimensions.get('window');
  const mode = useColorScheme();

  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight(); // returns 0 if no header
  const statusBarHeight =
    Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0;

  const [keyboardBehavior, setKeyboardBehavior] = useState<
    'padding' | 'height' | undefined
  >(Platform.OS === 'ios' ? 'padding' : 'height');

  useEffect(() => {
    const showListener = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardBehavior(Platform.OS === 'ios' ? 'padding' : 'height');
    });

    const hideListener = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardBehavior(undefined); // Remove behavior when keyboard hides
    });

    return () => {
      showListener.remove();
      hideListener.remove();
    };
  }, []);
  // For iOS use insets.top (not status bar) + header height
  const keyboardVerticalOffset = useMemo(() => {
  return Platform.OS === 'ios'
    ? (insets.top || 0) + (headerHeight || 0)
    : (statusBarHeight || 0) + (headerHeight || 0);
}, [insets.top, headerHeight, statusBarHeight]);

  // Compute if form is valid (all fields provided)
  const isFormValid =
    appId.trim().length > 0 &&
    authKey.trim().length > 0 &&
    selectedRegion.trim().length > 0;

  // Load existing credentials if any
  useFocusEffect(
    React.useCallback(() => {
      const onBackPress = () => {
        navigationRef.goBack();
        return true; // Prevent default behavior
      };
      const backHandler = BackHandler.addEventListener(
        'hardwareBackPress',
        onBackPress,
      );

      async function loadCredentials() {
        try {
          const credentialsStr = await AsyncStorage.getItem('appCredentials');
          if (credentialsStr) {
            const credentials = JSON.parse(credentialsStr);
            // Update 'stored' states
            setStoredAppId(credentials.appId || '');
            setStoredAuthKey(credentials.authKey || '');
            setStoredRegion(credentials.region || 'US');

            // Also set the fields so user sees them pre-populated
            setAppId(credentials.appId || '');
            setAuthKey(credentials.authKey || '');
            setSelectedRegion(credentials.region || 'US');
          }
        } catch (error) {
          console.log('Error loading stored credentials:', error);
        }
      }

      loadCredentials();

      return () => backHandler.remove();
    }, []),
  );

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  };

  const handleContinue = async (): Promise<void> => {
    // Validate the inputs.
    // If the user has modified a field and cleared it (i.e. the input becomes empty),
    // show a toast message.
    if (!appId.trim()) {
      showToast(t('APP_ENTER_APP_ID_ERROR'));
      return;
    }
    if (!authKey.trim()) {
      showToast(t('APP_ENTER_AUTH_KEY_ERROR'));
      return;
    }
    if (!selectedRegion.trim()) {
      showToast(t('APP_SELECT_REGION_ERROR'));
      return;
    }

    // Since all fields are non-empty, use their current values.
    const newAppId = appId.trim();
    const newAuthKey = authKey.trim();
    const newRegion = selectedRegion.trim();

    try {
      const credentials = {
        region: newRegion,
        appId: newAppId,
        authKey: newAuthKey,
      };
      console.log('Saving credentials:', credentials);
      await AsyncStorage.setItem('appCredentials', JSON.stringify(credentials));

      // Re-initialize with updated credentials
      await CometChatUIKit.init({
        appId: newAppId,
        authKey: newAuthKey,
        region: newRegion,
        // Keep the saved Kit direction: init without it would reset the kit to 'auto'.
        layoutDirection: await getKitDirection(),
        subscriptionType: CometChat.AppSettings
          .SUBSCRIPTION_TYPE_ALL_USERS as UIKitSettings['subscriptionType'],
        // Offline support is on in the sample app (see AppConstants.offlineEnabled).
        offline: AppConstants.offlineEnabled ? true : undefined,
      });
    } catch (error: any) {
      console.error('Failed to save credentials', error);
      showToast(withReason(t('APP_INIT_FAILED'), error));
      return;
    }

    // Navigate to the next screen.
    navigate('BottomTabNavigator');
    navigationRef.reset({
      index: 0,
      routes: [{ name: SCREEN_CONSTANTS.SAMPLE_USER }],
    });
  };

  return (
    <View
      style={[styles.container, { backgroundColor: theme.color.background2 }]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={keyboardBehavior} // Use dynamic behavior
        keyboardVerticalOffset={keyboardVerticalOffset}
      >
        <View style={styles.contentContainer}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header/Logo */}
            <View style={styles.logoContainer}>
              <Image
                // NOTE: actual asset filenames are lowercase (dark.png, light.png)
                source={
                  mode === 'dark'
                    ? require('../../assets/icons/dark.png')
                    : require('../../assets/icons/light.png')
                }
                style={{
                  width: width * 0.25,
                  height: width * 0.25,
                  resizeMode: 'contain',
                }}
              />
            </View>

            {/* Title */}
            <Text
              style={[
                theme.typography.heading2.bold,
                {
                  color: theme.color.textPrimary,
                  marginBottom: 20,
                  alignSelf: 'center',
                },
              ]}
            >
              {t('APP_CREDENTIALS')}
            </Text>

            {/* Region Selector */}
            <View style={styles.inputContainer}>
              <Text
                style={[
                  theme.typography.caption1.medium,
                  { color: theme.color.textPrimary, marginBottom: 10 },
                ]}
              >
                {t('REGION')}
              </Text>
              <View style={styles.regionRow}>
                {/* US */}
                <TouchableOpacity
                  style={[
                    styles.flagContainer,
                    {
                      backgroundColor:
                        selectedRegion === 'US'
                          ? theme.color.extendedPrimary50
                          : theme.color.background1,
                      borderColor:
                        selectedRegion === 'US'
                          ? theme.color.borderHighlight
                          : theme.color.borderDefault,
                    },
                  ]}
                  onPress={() => setSelectedRegion('US')}
                >
                  <View style={styles.flagInnerContainer}>
                    <Image
                      // us flag filename is lowercase in assets
                      source={require('../../assets/icons/us.png')}
                      style={styles.flagImage}
                    />
                    <Text
                      style={[
                        theme.typography.button.medium,
                        { color: theme.color.textSecondary },
                      ]}
                    >
                      {t('APP_REGION_US')}
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* EU */}
                <TouchableOpacity
                  style={[
                    styles.flagContainer,
                    {
                      backgroundColor:
                        selectedRegion === 'EU'
                          ? theme.color.extendedPrimary50
                          : theme.color.background1,
                      borderColor:
                        selectedRegion === 'EU'
                          ? theme.color.borderHighlight
                          : theme.color.borderDefault,
                    },
                  ]}
                  onPress={() => setSelectedRegion('EU')}
                >
                  <View style={styles.flagInnerContainer}>
                    <Image
                      // eu flag filename is lowercase in assets
                      source={require('../../assets/icons/eu.png')}
                      style={styles.flagImage}
                    />
                    <Text
                      style={[
                        theme.typography.button.medium,
                        { color: theme.color.textSecondary },
                      ]}
                    >
                      {t('APP_REGION_EU')}
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* IN */}
                <TouchableOpacity
                  style={[
                    styles.flagContainer,
                    {
                      backgroundColor:
                        selectedRegion === 'IN'
                          ? theme.color.extendedPrimary50
                          : theme.color.background1,
                      borderColor:
                        selectedRegion === 'IN'
                          ? theme.color.borderHighlight
                          : theme.color.borderDefault,
                    },
                  ]}
                  onPress={() => setSelectedRegion('IN')}
                >
                  <View style={styles.flagInnerContainer}>
                    <Image
                      // india flag filename appears as india.png in assets
                      source={require('../../assets/icons/india.png')}
                      style={styles.flagImage}
                    />
                    <Text
                      style={[
                        theme.typography.button.medium,
                        { color: theme.color.textSecondary },
                      ]}
                    >
                      {t('APP_REGION_IN')}
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>

            {/* App ID */}
            <View style={styles.inputContainer}>
              <Text
                style={[
                  theme.typography.caption1.medium,
                  { color: theme.color.textPrimary, paddingBottom: 5 },
                ]}
              >
                {t('APP_APP_ID_LABEL')}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    borderColor: theme.color.borderLight,
                    backgroundColor: theme.color.background2,
                    color: theme.color.textPrimary,
                  },
                ]}
                value={appId}
                onChangeText={setAppId}
                placeholder={t('APP_APP_ID_PLACEHOLDER')}
                placeholderTextColor={theme.color.textTertiary}
              />
            </View>

            {/* Auth Key */}
            <View style={styles.inputContainer}>
              <Text
                style={[
                  theme.typography.caption1.medium,
                  { color: theme.color.textPrimary, paddingBottom: 5 },
                ]}
              >
                {t('APP_AUTH_KEY_LABEL')}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    borderColor: theme.color.borderLight,
                    backgroundColor: theme.color.background2,
                    color: theme.color.textPrimary,
                  },
                ]}
                value={authKey}
                onChangeText={setAuthKey}
                placeholder={t('APP_AUTH_KEY_PLACEHOLDER')}
                placeholderTextColor={theme.color.textTertiary}
              />
            </View>
          </ScrollView>

          {/* Continue Button */}
          <View style={styles.buttonWrapper}>
            <TouchableOpacity
              style={[
                styles.continueButton,
                {
                  backgroundColor: theme.color.primaryButtonBackground,
                  opacity: isFormValid ? 1 : 0.6,
                },
              ]}
              onPress={handleContinue}
            >
              <Text
                style={[
                  theme.typography.button.medium,
                  { textAlign: 'center', color: theme.color.staticWhite },
                ]}
              >
                {t('CONTINUE')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
      {/* Toast Message */}
      {toastMessage && (
        <View style={styles.toastContainer}>
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      )}
    </View>
  );
};

export default AppCredentials;

const styles = StyleSheet.create({
  logoContainer: {
    alignItems: 'center',
    marginTop: Platform.OS === 'android' ? 30 : 50,
    marginBottom: 20,
  },
  inputContainer: {
    width: '100%',
    marginTop: 20,
  },
  regionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  flagContainer: {
    width: '32%',
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flagInnerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 5,
  },
  flagImage: {
    width: 30,
    height: 30,
    resizeMode: 'contain',
  },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  continueButton: {
    borderRadius: 8,
    paddingVertical: 12,
    width: '100%',
  },
  toastContainer: {
    position: 'absolute',
    bottom: '8%',
    left: 20,
    right: 20,
    backgroundColor: '#C73C3E',
    padding: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  toastText: {
    color: '#fff',
    fontSize: 14,
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    flex: 1,
    paddingHorizontal: 16,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 80,
  },
  buttonWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
  },
});
