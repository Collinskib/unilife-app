// Interactive push notifications: native quick replies, foreground routing,
// Android headless presentation, and the deep-link handoff into Expo Router.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { router } from 'expo-router';
import { api } from './api';
import { presentInAppMessage } from './inAppMessages';

export const CHAT_CATEGORY = 'CHAT_MESSAGE';
export const REPLY_ACTION = 'REPLY';
export const CHAT_CHANNEL = 'chat_messages';
export const REPLY_STATUS_CHANNEL = 'chat_reply_status';
const BACKGROUND_NOTIFICATION_TASK = 'UNILIFE_CHAT_NOTIFICATION_TASK';

type ChatMessageData = {
  chatId: string;
  senderName: string;
  body: string;
  avatarUrl?: string;
  url?: string;
};

const processedResponses = new Set<string>();
let configurePromise: Promise<void> | null = null;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function jsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string' || !value) return {};
  try {
    return record(JSON.parse(value));
  } catch {
    return {};
  }
}

// Responses delivered to a headless Android task are raw native objects. Their
// custom payload is often in content.dataString; foreground listeners receive
// the same payload already parsed into content.data.
function contentData(content: unknown): Record<string, unknown> {
  const value = record(content);
  const embedded = jsonObject(value.dataString);
  if (Object.keys(embedded).length) return embedded;

  const direct = record(value.data);
  if (direct.type) return direct;
  const nested = jsonObject(direct.dataString);
  if (Object.keys(nested).length) return nested;
  return direct;
}

// Headless Android pushes arrive as the raw FCM payload. Expo places the
// server-side `data` object in FCM's `body` field, surfaced here as dataString.
function backgroundTaskData(payload: unknown): Record<string, unknown> {
  const root = record(payload);
  const fcmData = record(root.data);
  const embedded = jsonObject(fcmData.dataString);
  if (Object.keys(embedded).length) return embedded;
  if (fcmData.type) return fcmData;

  const body = record(root.body);
  if (body.type) return body;
  return root.type ? root : {};
}

export function chatMessageData(value: unknown): ChatMessageData | null {
  const data = record(value);
  if (data.type !== 'chat_message') return null;
  const rawChatId = data.chat_id ?? data.conversationId ?? data.conversation_id;
  if (rawChatId === undefined || rawChatId === null || rawChatId === '') return null;
  return {
    chatId: String(rawChatId),
    senderName: typeof data.sender_name === 'string' && data.sender_name ? data.sender_name : 'New message',
    body: typeof data.message_body === 'string' && data.message_body ? data.message_body : 'sent you a message',
    avatarUrl: typeof data.sender_avatar_url === 'string' && data.sender_avatar_url ? data.sender_avatar_url : undefined,
    url: typeof data.url === 'string' && data.url ? data.url : undefined,
  };
}

function chatPayload(chat: ChatMessageData): Record<string, unknown> {
  return {
    type: 'chat_message',
    chat_id: chat.chatId,
    sender_name: chat.senderName,
    message_body: chat.body,
    sender_avatar_url: chat.avatarUrl,
    url: chat.url,
    categoryIdentifier: CHAT_CATEGORY,
  };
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

function openPath(path: string | null) {
  if (path) router.push(path as never);
}

function openChat(chatId: string) {
  openPath(`/chat/${encodeURIComponent(chatId)}`);
}

async function dismissNotification(identifier?: string) {
  if (!identifier) return;
  try { await Notifications.dismissNotificationAsync(identifier); } catch {}
}

async function sendChatReply(chatId: string, body: string) {
  await api.post(`/chat/${encodeURIComponent(chatId)}`, { body });
  // Quick replies happen outside the chat screen. Read acknowledgement must
  // not make an otherwise successful reply look failed, so it is best-effort.
  try {
    await api.post(`/chat/${encodeURIComponent(chatId)}`, { do: 'read' });
  } catch {}
}

function immediateTrigger(channelId?: string): Notifications.NotificationTriggerInput {
  return Platform.OS === 'android' && channelId ? { channelId } : null;
}

async function dismissAfterTwoSeconds(identifier: string, wait: boolean) {
  const clear = async () => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await dismissNotification(identifier);
  };
  if (wait) await clear();
  else void clear();
}

async function presentNativeChatNotification(chat: ChatMessageData) {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: chat.senderName,
      body: chat.body,
      data: chatPayload(chat),
      categoryIdentifier: CHAT_CATEGORY,
      color: '#0B3D3A',
      threadIdentifier: `chat-${chat.chatId}`,
      sound: 'default',
      priority: Notifications.AndroidNotificationPriority.HIGH,
      interruptionLevel: 'active',
    },
    trigger: immediateTrigger(CHAT_CHANNEL),
  });
}

async function presentReplySent(senderName: string, waitForClear = false) {
  try {
    const identifier = await Notifications.scheduleNotificationAsync({
      content: {
        title: `Reply sent to ${senderName} ✨`,
        body: '',
        sound: false,
        color: '#0B3D3A',
        priority: Notifications.AndroidNotificationPriority.MIN,
        interruptionLevel: 'passive',
        data: { type: 'chat_reply_status' },
      },
      trigger: immediateTrigger(REPLY_STATUS_CHANNEL),
    });
    await dismissAfterTwoSeconds(identifier, waitForClear);
  } catch {}
}

async function presentReplyError(chat: ChatMessageData, replyBody: string) {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Failed to send',
        body: 'Tap to retry.',
        sound: false,
        color: '#C0392B',
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: {
          type: 'chat_reply_error',
          chat_id: chat.chatId,
          reply_body: replyBody,
          sender_name: chat.senderName,
          sender_avatar_url: chat.avatarUrl,
        },
      },
      trigger: immediateTrigger(REPLY_STATUS_CHANNEL),
    });
  } catch {}
}

async function sendReplyAndReport(
  chat: ChatMessageData,
  replyBody: string,
  notificationIdentifier?: string,
  waitForClear = false,
) {
  try {
    await sendChatReply(chat.chatId, replyBody);
    await dismissNotification(notificationIdentifier);
    await presentReplySent(chat.senderName, waitForClear);
  } catch {
    await dismissNotification(notificationIdentifier);
    await presentReplyError(chat, replyBody);
  }
}

function responseKey(response: Notifications.NotificationResponse): string {
  return [
    response.notification.request.identifier,
    response.actionIdentifier,
    response.userText ?? '',
  ].join(':');
}

function markResponseHandled(response: Notifications.NotificationResponse): boolean {
  const key = responseKey(response);
  if (processedResponses.has(key)) return false;
  processedResponses.add(key);
  setTimeout(() => processedResponses.delete(key), 60_000);
  return true;
}

export async function handleNotificationResponse(
  response: Notifications.NotificationResponse,
  options: { waitForStatusClear?: boolean; skipDedupe?: boolean } = {},
) {
  if (!options.skipDedupe && !markResponseHandled(response)) return;

  const data = contentData(response.notification.request.content);
  const identifier = response.notification.request.identifier;

  if (data.type === 'chat_reply_error') {
    const chat = chatMessageData({
      ...data,
      type: 'chat_message',
      message_body: '',
    });
    const replyBody = typeof data.reply_body === 'string' ? data.reply_body : '';
    if (chat && replyBody.trim()) {
      await sendReplyAndReport(chat, replyBody, identifier, options.waitForStatusClear);
      return;
    }
  }

  const chat = chatMessageData(data);
  if (!chat) {
    const url = data.url;
    if (typeof url === 'string') openPath(urlToAppPath(url));
    return;
  }

  const replyBody = response.userText?.trim() ?? '';
  if (response.actionIdentifier === REPLY_ACTION && replyBody) {
    await sendReplyAndReport(chat, replyBody, identifier, options.waitForStatusClear);
    return;
  }

  openChat(chat.chatId);
}

async function presentHeadlessChatNotification(payload: unknown): Promise<boolean> {
  const chat = chatMessageData(backgroundTaskData(payload));
  if (!chat) return false;
  await presentNativeChatNotification(chat);
  return true;
}

if (!TaskManager.isTaskDefined(BACKGROUND_NOTIFICATION_TASK)) {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(
    BACKGROUND_NOTIFICATION_TASK,
    async ({ data, error }) => {
      if (error) return Notifications.BackgroundNotificationTaskResult.Failed;
      try {
        await configureNotificationInfrastructure();
        if (data && typeof data === 'object' && 'actionIdentifier' in data) {
          await handleNotificationResponse(data as Notifications.NotificationResponse, {
            waitForStatusClear: true,
          });
          return Notifications.BackgroundNotificationTaskResult.NoData;
        }
        return await presentHeadlessChatNotification(data)
          ? Notifications.BackgroundNotificationTaskResult.NewData
          : Notifications.BackgroundNotificationTaskResult.NoData;
      } catch {
        return Notifications.BackgroundNotificationTaskResult.Failed;
      }
    },
  );
}

export function configureNotificationInfrastructure(): Promise<void> {
  if (configurePromise) return configurePromise;

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      // Chat pushes get a product-designed foreground toast instead of the
      // OS banner. Background/killed delivery still uses the native banner.
      if (chatMessageData(contentData(notification.request.content))) {
        return {
          shouldShowBanner: false,
          shouldShowList: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
        };
      }
      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      };
    },
  });

  configurePromise = (async () => {
    const jobs: Promise<unknown>[] = [
      Notifications.setNotificationCategoryAsync(CHAT_CATEGORY, [
        {
          identifier: REPLY_ACTION,
          buttonTitle: 'Reply',
          textInput: {
            placeholder: 'Message…',
            submitButtonTitle: 'Send',
          },
          options: { opensAppToForeground: false },
        },
      ], {
        previewPlaceholder: 'New message',
      }),
      Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK),
    ];

    if (Platform.OS === 'android') {
      jobs.push(
        Notifications.setNotificationChannelAsync(CHAT_CHANNEL, {
          name: 'Messages',
          importance: AndroidImportance.HIGH,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 180, 120, 180],
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync(REPLY_STATUS_CHANNEL, {
          name: 'Reply status',
          importance: AndroidImportance.LOW,
          sound: null,
          enableVibrate: false,
          showBadge: false,
        }),
      );
    }

    await Promise.allSettled(jobs);
  })();

  return configurePromise;
}

export function setupNotificationResponses() {
  void configureNotificationInfrastructure();

  const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
    const chat = chatMessageData(contentData(notification.request.content));
    if (!chat) return;
    presentInAppMessage({
      key: notification.request.identifier,
      chatId: chat.chatId,
      senderName: chat.senderName,
      body: chat.body,
      avatarUrl: chat.avatarUrl,
    });
  });

  const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
    // iOS gives the app only a short background window for notification
    // actions. Keeping the two-second auto-clear promise alive gives the
    // success state its best chance to remove itself before suspension.
    void handleNotificationResponse(response, {
      waitForStatusClear: response.actionIdentifier === REPLY_ACTION,
    });
    // Consume the response even when the app was already running. Otherwise a
    // later cold start can expose the same quick reply through
    // getLastNotificationResponseAsync and send it a second time.
    try { Notifications.clearLastNotificationResponse(); } catch {}
  });

  Notifications.getLastNotificationResponseAsync()
    .then((response) => {
      if (!response) return;
      void handleNotificationResponse(response, {
        waitForStatusClear: response.actionIdentifier === REPLY_ACTION,
      });
      try { Notifications.clearLastNotificationResponse(); } catch {}
    })
    .catch(() => {});

  return () => {
    receivedSub.remove();
    responseSub.remove();
  };
}
