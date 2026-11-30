import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, DevSettings, I18nManager } from 'react-native';
import * as RNLocalize from 'react-native-localize';
import { CometChatUIKit } from '@cometchat/chat-uikit-react-native';
import type { CometChatLayoutDirection } from '@cometchat/chat-uikit-react-native';
import { appTranslations } from './appTranslations';

/**
 * Sample-app settings for right-to-left (ENG-41318). Two separate switches, as in the RTL guide:
 * - Language: the app's language. An RTL language makes the WHOLE app RTL through
 *   I18nManager.forceRTL, which only applies after a reload — that is the app's job, not the kit's.
 * - Kit direction: only the kit's layout (CometChatUIKit's layoutDirection), no reload.
 */
export type AppLanguage = 'auto' | 'en' | 'ar';
export type KitDirection = CometChatLayoutDirection;

const LANGUAGE_KEY = '@rtl_language';
const DIRECTION_KEY = '@rtl_kit_direction';
// The RTL languages the app actually shows (an RTL device language without strings falls back to
// English, which must stay LTR). Add a language here when its strings ship.
const SHOWN_RTL_LANGUAGES = ['ar'];

// Each language is named in its own language (an endonym), so it reads the same whatever the app is
// set to; only "Device language" is translated (appTranslations.ts).
const LANGUAGE_NAMES: Record<Exclude<AppLanguage, 'auto'>, string> = {
  en: 'English',
  ar: 'العربية',
};
export const APP_LANGUAGES: AppLanguage[] = ['auto', 'en', 'ar'];
export const languageLabel = (language: AppLanguage, t: (key: string) => string) =>
  language === 'auto' ? t('APP_DEVICE_LANGUAGE') : LANGUAGE_NAMES[language];

/** Translation keys for the kit-direction choices (appTranslations.ts). */
export const DIRECTION_LABEL_KEYS: Record<KitDirection, string> = {
  auto: 'APP_DIRECTION_AUTO',
  ltr: 'APP_DIRECTION_LTR',
  rtl: 'APP_DIRECTION_RTL',
};

export async function getAppLanguage(): Promise<AppLanguage> {
  const value = await AsyncStorage.getItem(LANGUAGE_KEY);
  return value === 'en' || value === 'ar' ? value : 'auto';
}

export async function getKitDirection(): Promise<KitDirection> {
  const value = await AsyncStorage.getItem(DIRECTION_KEY);
  return value === 'ltr' || value === 'rtl' ? value : 'auto';
}

/** Whether the language the app shows is RTL; 'auto' means the device language, if the app has it. */
export const isRTLLanguage = (language: AppLanguage) =>
  SHOWN_RTL_LANGUAGES.includes(
    language === 'auto' ? RNLocalize.getLocales()[0]?.languageCode ?? 'en' : language
  );

/**
 * Saves the language. When it changes the app's direction, sets forceRTL and reloads: React Native
 * applies forceRTL only from the next start. DevSettings.reload exists in debug builds; a release
 * build asks the user to restart (or use a restart library such as react-native-restart).
 */
export async function setAppLanguage(language: AppLanguage, onLanguage: (l: AppLanguage) => void) {
  await AsyncStorage.setItem(LANGUAGE_KEY, language);
  onLanguage(language);
  const rtl = isRTLLanguage(language);
  // Always store the wanted direction: an earlier choice may still be waiting for a restart, and
  // isRTL only reports what the app started with. Reload only when the running layout differs.
  // allowRTL too: React Native makes the app RTL when forced OR when RTL is allowed and the device
  // language is RTL, so English on an Arabic phone needs allowRTL(false).
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  if (rtl === I18nManager.isRTL) return;
  if (__DEV__) {
    // Let the chooser finish closing first: reloading while iOS dismisses an alert froze the app.
    setTimeout(() => DevSettings.reload(), 400);
  } else {
    // Translated in the language just chosen: the provider only picks it up on the next render.
    // Both keys are app-only, so the app bundle is enough (other languages fall back to English).
    const lang = language === 'auto' ? RNLocalize.getLocales()[0]?.languageCode ?? 'en' : language;
    const t = (key: string) => appTranslations[lang]?.[key] ?? appTranslations.en[key];
    // Our own button too (ENG-57297): with none, Android shows a hard-coded English 'OK' and iOS
    // shows UIKit's OK in the phone's language, not the app's.
    Alert.alert(t('APP_RESTART_REQUIRED_TITLE'), t('APP_RESTART_REQUIRED_MESSAGE'), [
      { text: t('APP_OK') },
    ]);
  }
}

/** Saves the kit direction and applies it to kit screens created from now on (no reload). */
export async function setKitDirection(direction: KitDirection) {
  await AsyncStorage.setItem(DIRECTION_KEY, direction);
  CometChatUIKit.setLayoutDirection(direction);
}

/** App-level state for the two switches, provided by App.tsx and read by the avatar menu. */
export const RtlSettingsContext = React.createContext<{
  language: AppLanguage;
  kitDirection: KitDirection;
  chooseLanguage: (language: AppLanguage) => void;
  chooseKitDirection: (direction: KitDirection) => void;
}>({
  language: 'auto',
  kitDirection: 'auto',
  chooseLanguage: () => {},
  chooseKitDirection: () => {},
});
