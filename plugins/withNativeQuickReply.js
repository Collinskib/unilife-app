const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SERVICE_SOURCE = path.join(__dirname, 'android', 'UniLifeNotificationsService.kt');
const SERVICE_TARGET = path.join('app', 'src', 'main', 'java', 'ke', 'co', 'unilife', 'UniLifeNotificationsService.kt');

function notificationAction(name) {
  return { $: { 'android:name': name } };
}

function withNativeQuickReply(config) {
  config = withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest.$ = manifest.$ || {};
    const application = manifest.application?.[0];
    if (!application) return config;
    application.receiver = application.receiver || [];

    application.receiver = application.receiver.filter((receiver) => {
      const name = receiver.$?.['android:name'];
      return name !== '.UniLifeNotificationsService' && name !== 'expo.modules.notifications.service.NotificationsService';
    });

    // Expo's library receiver is declared at priority -1 specifically so an
    // app-level subclass can win receiver selection without removing it. Keeping
    // the original receiver also preserves notification pending intents created
    // before the app was upgraded.

    application.receiver.push({
      $: {
        'android:name': '.UniLifeNotificationsService',
        'android:enabled': 'true',
        'android:exported': 'false',
      },
      'intent-filter': [
        {
          $: { 'android:priority': '1000' },
          action: [
            notificationAction('expo.modules.notifications.NOTIFICATION_EVENT'),
            notificationAction('android.intent.action.BOOT_COMPLETED'),
            notificationAction('android.intent.action.REBOOT'),
            notificationAction('android.intent.action.QUICKBOOT_POWERON'),
            notificationAction('com.htc.intent.action.QUICKBOOT_POWERON'),
          ],
        },
      ],
    });

    return config;
  });

  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const target = path.join(config.modRequest.platformProjectRoot, SERVICE_TARGET);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(SERVICE_SOURCE, target);
      return config;
    },
  ]);

  return config;
}

module.exports = withNativeQuickReply;
