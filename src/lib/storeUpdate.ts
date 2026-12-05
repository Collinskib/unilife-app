// Play Store / App Store update prompt — wraps expo-in-app-updates.
// Android shows Play's native flexible/immediate flow (picked from the
// update priority set in Play Console); iOS falls back to an App Store sheet.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as ExpoInAppUpdates from 'expo-in-app-updates';

const DISMISSED_KEY = 'unilife.storeUpdate.dismissedVersion';

// Returns true when an update flow was started. Never throws — update
// checks must never break the app.
export async function maybePromptStoreUpdate(): Promise<boolean> {
  if (__DEV__ || Platform.OS === 'web') return false;
  try {
    const result = await ExpoInAppUpdates.checkForUpdate();
    if (!result.updateAvailable) return false;

    // Don't re-prompt for a store version the user already dismissed.
    if (result.storeVersion) {
      const dismissed = await AsyncStorage.getItem(DISMISSED_KEY);
      if (dismissed === result.storeVersion) return false;
    }

    // No arg: Android picks flexible/immediate from the Play Console
    // update priority; iOS opens the App Store sheet.
    const started = await ExpoInAppUpdates.startUpdate();
    if (started && result.storeVersion) {
      await AsyncStorage.setItem(DISMISSED_KEY, result.storeVersion);
    }
    return started;
  } catch {
    return false;
  }
}
