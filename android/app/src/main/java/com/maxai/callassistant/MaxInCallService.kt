package com.maxai.callassistant

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.telecom.Call
import android.telecom.InCallService
import androidx.core.app.NotificationCompat

/**
 * Official Android InCallService (active ONLY when the user grants ROLE_DIALER).
 * Tracks real incoming cellular calls even when MAX AI is in the background, posts
 * a high-priority foreground call notification with full-screen intent, and registers
 * calls in CallStateRegistry for explicit "Allow MAX to Answer" / "Decline" consent.
 *
 * Strictly NEVER answers a call automatically and NEVER records call audio.
 */
class MaxInCallService : InCallService() {
    companion object {
        const val CHANNEL_ID = "max_ai_incoming_calls"
        private const val FOREGROUND_NOTIFICATION_ID = 4101
    }

    private val callbacks = mutableMapOf<Call, Call.Callback>()

    override fun onCreate() {
        super.onCreate()
        ensureNotificationChannel()
    }

    override fun onCallAdded(call: Call) {
        super.onCallAdded(call)

        val callback = object : Call.Callback() {
            override fun onStateChanged(updatedCall: Call, state: Int) {
                if (state == Call.STATE_DISCONNECTED) {
                    CallStateRegistry.unregisterTelecomCall(updatedCall)
                    callbacks.remove(updatedCall)
                    clearForegroundIfIdle()
                }
            }
        }
        callbacks[call] = callback
        call.registerCallback(callback)

        val currentState = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            call.details.state
        } else {
            @Suppress("DEPRECATION")
            call.state
        }

        if (currentState == Call.STATE_RINGING) {
            val number = call.details?.handle?.schemeSpecificPart
            val name = call.details?.callerDisplayName
            val info = CallStateRegistry.registerTelecomCall(
                call = call,
                callerName = name,
                callerNumber = number,
                hasAudioBridge = MaxCallAudioBridge.isRealCallAudioSupported(),
            )

            postIncomingCallForegroundAlert(info)

            // Bring MAX AI forward when allowed by the OS so the permission prompt opens immediately
            val launchIntent = buildLaunchIntent()
            try {
                startActivity(launchIntent)
            } catch (_: Throwable) {
                // Android 10+ / OEM ROMs may block background launches; the high-priority notification handles it safely
            }
        }
    }

    override fun onCallRemoved(call: Call) {
        super.onCallRemoved(call)
        callbacks.remove(call)?.let { call.unregisterCallback(it) }
        CallStateRegistry.unregisterTelecomCall(call)
        clearForegroundIfIdle()
    }

    override fun onDestroy() {
        callbacks.forEach { (call, cb) ->
            try {
                call.unregisterCallback(cb)
            } catch (_: Throwable) {
                // ignore
            }
        }
        callbacks.clear()
        clearForegroundIfIdle()
        super.onDestroy()
    }

    private fun buildLaunchIntent(): Intent =
        Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(MainActivity.EXTRA_OPEN_CALL_PERMISSION, true)
        }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Incoming Call Permission Alerts",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "Alerts you to Allow MAX to Answer or Decline an incoming cellular call."
            lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(channel)
    }

    private fun postIncomingCallForegroundAlert(info: TrackedCallInfo) {
        val callerDisplay = when {
            !info.callerName.isNullOrBlank() && !info.callerNumber.isNullOrBlank() ->
                "${info.callerName} (${info.callerNumber})"
            !info.callerName.isNullOrBlank() -> info.callerName
            !info.callerNumber.isNullOrBlank() -> info.callerNumber
            else -> "Incoming Call"
        }

        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            buildLaunchIntent(),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.sym_call_incoming)
            .setContentTitle("MAX AI — Incoming Call")
            .setContentText("$callerDisplay · Tap to Allow or Decline")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .setFullScreenIntent(pendingIntent, true)
            .build()

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    FOREGROUND_NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL,
                )
            } else {
                startForeground(FOREGROUND_NOTIFICATION_ID, notification)
            }
        } catch (_: Throwable) {
            // Fall back to a regular notification if Android blocks foreground promotion
            val nm = getSystemService(NotificationManager::class.java)
            try {
                nm?.notify(FOREGROUND_NOTIFICATION_ID, notification)
            } catch (_: Throwable) {
                // Ignore if POST_NOTIFICATIONS was denied
            }
        }
    }

    private fun clearForegroundIfIdle() {
        if (callbacks.isNotEmpty()) return
        try {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } catch (_: Throwable) {
            // ignore
        }
        try {
            getSystemService(NotificationManager::class.java)?.cancel(FOREGROUND_NOTIFICATION_ID)
        } catch (_: Throwable) {
            // ignore
        }
    }
}
