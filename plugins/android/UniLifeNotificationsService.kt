package ke.co.unilife

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.notifications.notifications.model.NotificationResponse
import expo.modules.notifications.notifications.model.TextInputNotificationResponse
import expo.modules.notifications.service.NotificationsService
import org.json.JSONObject
import java.net.HttpURLConnection
import java.io.File
import java.net.URL
import java.util.Collections

/**
 * Lightweight native handling for direct notification replies.
 *
 * Android can kill a cold React Native headless process before the JS bundle
 * finishes loading on low-memory devices. This receiver is intentionally small:
 * it reads the Sanctum token from AsyncStorage, posts the reply natively, and
 * only falls back to Expo's normal handling for non-quick-reply events.
 */
class UniLifeNotificationsService : NotificationsService() {
  companion object {
    private const val TAG = "UniLifeQuickReply"
    private const val EVENT_TYPE_KEY = "type"
    private const val RETRY_EVENT_TYPE = "unilifeRetryChatReply"
    private const val REPLY_ACTION = "REPLY"
    private const val API_BASE = "https://unilife.co.ke/api"
    private const val TOKEN_KEY = "unilife.token"
    private const val REPLY_STATUS_CHANNEL = "chat_reply_status"
    private const val BRAND_COLOR = 0xFF0B3D3A.toInt()
    private const val ERROR_COLOR = 0xFFC0392B.toInt()
    private const val STATUS_NOTIFICATION_ID = 41
    private val activeReplies = Collections.synchronizedSet(mutableSetOf<String>())
  }

  private data class StorageLocation(
    val databaseName: String,
    val tableName: String,
  )

  override fun handleIntent(context: Context, intent: Intent) {
    if (
      intent.action == NotificationsService.NOTIFICATION_EVENT_ACTION &&
      intent.getStringExtra(EVENT_TYPE_KEY) == RETRY_EVENT_TYPE
    ) {
      val chatId = intent.getStringExtra("chat_id").orEmpty()
      val senderName = intent.getStringExtra("sender_name").orEmpty().ifEmpty { "them" }
      val replyBody = intent.getStringExtra("reply_body").orEmpty()
      if (chatId.isNotEmpty() && replyBody.isNotBlank()) {
        sendQuickReply(context, chatId, senderName, replyBody, null)
      }
      return
    }

    super.handleIntent(context, intent)
  }

  override fun onReceiveNotificationResponse(context: Context, intent: Intent) {
    val response = try {
      NotificationsService.getNotificationResponseFromBroadcastIntent(intent)
    } catch (error: Exception) {
      Log.w(TAG, "Could not parse notification response", error)
      null
    }

    if (response != null && handleQuickReplyResponse(context, response)) {
      return
    }

    super.onReceiveNotificationResponse(context, intent)
  }

  private fun handleQuickReplyResponse(
    context: Context,
    response: NotificationResponse,
  ): Boolean {
    if (response.actionIdentifier != REPLY_ACTION) return false

    val textResponse = response as? TextInputNotificationResponse ?: return false
    val replyBody = textResponse.userText.trim()
    if (replyBody.isEmpty()) return false

    val payload = response.notification.notificationRequest.content.body ?: return false
    if (payload.optString("type") != "chat_message") return false

    val chatId = payload.optString("chat_id").trim()
    if (chatId.isEmpty()) return false

    val senderName = payload.optString("sender_name").ifEmpty { "them" }
    val notificationIdentifier = response.notification.notificationRequest.identifier
    sendQuickReply(context, chatId, senderName, replyBody, notificationIdentifier)
    return true
  }

  private fun sendQuickReply(
    context: Context,
    chatId: String,
    senderName: String,
    replyBody: String,
    notificationIdentifier: String?,
  ) {
    val dedupeKey = "$chatId:${replyBody.hashCode()}"
    if (!activeReplies.add(dedupeKey)) return

    try {
      ensureReplyStatusChannel(context)
      val token = readAuthToken(context)
      val sent = token != null && postChatJson(
        chatId = chatId,
        token = token,
        payload = JSONObject().put("body", replyBody),
      )

      if (sent) {
        Log.d(TAG, "Native quick reply sent")
        cancelOriginalNotification(context, notificationIdentifier, chatId)
        cancelReplyStatus(context, chatId)
        showReplySent(context, chatId, senderName)
        // Read acknowledgement is best-effort, matching the in-app quick-reply path.
        val readAcknowledged = postChatJson(
          chatId = chatId,
          token = token,
          payload = JSONObject().put("do", "read"),
        ) || postChatJson(
          chatId = chatId,
          token = token,
          payload = JSONObject().put("do", "read"),
        )
        if (!readAcknowledged) {
          Log.d(TAG, "Read acknowledgement failed after native quick reply")
        }
      } else {
        cancelOriginalNotification(context, notificationIdentifier, chatId)
        showReplyError(context, chatId, senderName, replyBody)
      }
    } catch (error: Exception) {
      Log.w(TAG, "Native quick reply failed", error)
      cancelOriginalNotification(context, notificationIdentifier, chatId)
      showReplyError(context, chatId, senderName, replyBody)
    } finally {
      activeReplies.remove(dedupeKey)
    }
  }

  private fun postChatJson(chatId: String, token: String?, payload: JSONObject, timeoutMs: Int = 6_000): Boolean {
    if (token.isNullOrBlank()) return false

    var connection: HttpURLConnection? = null
    return try {
      val encodedChatId = android.net.Uri.encode(chatId)
      val urlConnection = (URL("$API_BASE/chat/$encodedChatId").openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = timeoutMs
        readTimeout = timeoutMs
        doOutput = true
        setRequestProperty("Accept", "application/json")
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("Authorization", "Bearer $token")
      }
      connection = urlConnection

      urlConnection.outputStream.use { output ->
        output.write(payload.toString().toByteArray(Charsets.UTF_8))
      }

      urlConnection.responseCode in 200..299
    } catch (error: Exception) {
      Log.w(TAG, "Chat reply request failed", error)
      false
    } finally {
      connection?.disconnect()
    }
  }

  private fun readAuthToken(context: Context): String? {
    readNativeTokenFile(context)?.let { return it }

    val locations = listOf(
      StorageLocation(databaseName = "RKStorage", tableName = "catalystLocalStorage"),
      StorageLocation(databaseName = "AsyncStorage", tableName = "Storage"),
    )

    for (location in locations) {
      val file = context.getDatabasePath(location.databaseName)
      if (!file.exists()) continue

      var database: SQLiteDatabase? = null
      try {
        database = SQLiteDatabase.openDatabase(
          file.absolutePath,
          null,
          SQLiteDatabase.OPEN_READWRITE,
        )
        database.rawQuery(
          "SELECT `value` FROM `${location.tableName}` WHERE `key` = ? LIMIT 1",
          arrayOf(TOKEN_KEY),
        ).use { cursor ->
          if (cursor.moveToFirst()) {
            val token = cursor.getString(0)
            if (!token.isNullOrBlank()) return token
          }
        }
      } catch (error: Exception) {
        Log.w(TAG, "Could not read auth token from ${location.databaseName}", error)
      } finally {
        database?.close()
      }
    }

    return null
  }

  private fun readNativeTokenFile(context: Context): String? {
    return try {
      val token = File(context.filesDir, "unilife.auth-token").takeIf { it.exists() }?.readText()?.trim()
      token?.takeIf { it.isNotEmpty() }
    } catch (error: Exception) {
      Log.w(TAG, "Could not read native auth token file", error)
      null
    }
  }

  private fun cancelOriginalNotification(
    context: Context,
    notificationIdentifier: String?,
    chatId: String,
  ) {
    if (notificationIdentifier.isNullOrEmpty()) return

    val notifications = NotificationManagerCompat.from(context)
    notifications.cancel(notificationIdentifier, 0)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      val group = "chat-$chatId"
      val systemNotifications = context.getSystemService(NotificationManager::class.java) ?: return
      val hasRemainingChild = systemNotifications.activeNotifications.any { statusBarNotification ->
        statusBarNotification.tag != notificationIdentifier &&
          statusBarNotification.notification.group == group &&
          (statusBarNotification.notification.flags and android.app.Notification.FLAG_GROUP_SUMMARY) == 0
      }
      if (!hasRemainingChild) {
        systemNotifications.cancel(
          "$group:expo-group-summary",
          "expo-group-summary".hashCode(),
        )
      }
    }
  }

  private fun ensureReplyStatusChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val channel = NotificationChannel(
      REPLY_STATUS_CHANNEL,
      "Reply status",
      NotificationManager.IMPORTANCE_LOW,
    ).apply {
      description = "Quick reply confirmations"
      enableVibration(false)
      setSound(null, null)
      setShowBadge(false)
    }
    manager.createNotificationChannel(channel)
  }

  private fun statusTag(chatId: String) = "unilife-reply-status-$chatId"

  private fun cancelReplyStatus(context: Context, chatId: String) {
    NotificationManagerCompat.from(context).cancel(statusTag(chatId), STATUS_NOTIFICATION_ID)
  }

  private fun showReplySent(context: Context, chatId: String, senderName: String) {
    val notification = NotificationCompat.Builder(context, REPLY_STATUS_CHANNEL)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle("Reply sent to $senderName ✨")
      .setColor(BRAND_COLOR)
      .setColorized(true)
      .setPriority(NotificationCompat.PRIORITY_MIN)
      .setAutoCancel(true)
      .setTimeoutAfter(2_000)
      .build()

    NotificationManagerCompat.from(context).notify(
      statusTag(chatId),
      STATUS_NOTIFICATION_ID,
      notification,
    )
  }

  private fun showReplyError(
    context: Context,
    chatId: String,
    senderName: String,
    replyBody: String,
  ) {
    val retryIntent = Intent(NotificationsService.NOTIFICATION_EVENT_ACTION)
      .setClass(context, UniLifeNotificationsService::class.java)
      .putExtra(EVENT_TYPE_KEY, RETRY_EVENT_TYPE)
      .putExtra("chat_id", chatId)
      .putExtra("sender_name", senderName)
      .putExtra("reply_body", replyBody)

    val retryPendingIntent = PendingIntent.getBroadcast(
      context,
      chatId.hashCode(),
      retryIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val notification = NotificationCompat.Builder(context, REPLY_STATUS_CHANNEL)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle("Failed to send")
      .setContentText("Tap to retry.")
      .setColor(ERROR_COLOR)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setContentIntent(retryPendingIntent)
      .setAutoCancel(true)
      .addAction(android.R.drawable.ic_menu_send, "Retry", retryPendingIntent)
      .build()

    NotificationManagerCompat.from(context).notify(
      statusTag(chatId),
      STATUS_NOTIFICATION_ID,
      notification,
    )
  }
}
