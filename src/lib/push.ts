// Expo push registration. Tokens are posted to the Laravel /devices endpoint;
// UniLifeNotification reaches them through the ExpoPushChannel on the backend.
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { api } from './api';
import { configureNotificationInfrastructure } from './notifications';

let registered = false;

export async function registerForPush() {
  if (registered || !Device.isDevice) return;
  try {
    await configureNotificationInfrastructure();
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') return;
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    const token = (
      await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined
      )
    ).data;
    await api.post('/devices', { token, platform: Platform.OS });
    registered = true;
  } catch {
    // push is best-effort — never block the app on it
  }
}
