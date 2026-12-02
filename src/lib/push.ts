// Expo push registration + notification tap routing.
// Tokens are posted to the Laravel /devices endpoint; UniLifeNotification
// reaches them through the ExpoPushChannel on the backend.
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { api } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let registered = false;

export async function registerForPush() {
  if (registered || !Device.isDevice) return;
  try {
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

// Backend sends the web path (e.g. /people/jane, /messages/12); map the ones
// the app can open onto its own routes.
function urlToAppPath(url: string): string | null {
  try {
    const { pathname } = new URL(url);
    const seg = pathname.split('/').filter(Boolean);
    if (seg[0] === 'people' && seg[1]) return `/person/${seg[1]}`;
    if (seg[0] === 'messages' && seg[1]) return `/chat/${seg[1]}`;
  } catch {}
  return null;
}

function openFromResponse(res: Notifications.NotificationResponse | null) {
  const url = res?.notification.request.content.data?.url;
  if (typeof url !== 'string') return;
  const path = urlToAppPath(url);
  if (path) router.push(path as never);
}

export function setupNotificationResponses() {
  const sub = Notifications.addNotificationResponseReceivedListener(openFromResponse);
  Notifications.getLastNotificationResponseAsync().then(openFromResponse);
  return () => sub.remove();
}
