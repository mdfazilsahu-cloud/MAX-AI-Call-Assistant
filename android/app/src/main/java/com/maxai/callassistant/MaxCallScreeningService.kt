package com.maxai.callassistant

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.telecom.Call
import android.telecom.CallScreeningService
import androidx.core.app.NotificationCompat

/**
 * Official Android CallScreeningService (requires Android 10+ ROLE_CALL_SCREENING).
 * Detects incoming cellular calls even in the background, alerts the user with a
 * high-priority notification when ROLE_DIALER is not held, and reports caller metadata
 * to MAX AI. Strictly NEVER blocks, silences, rejects, or auto-answers calls.
 */
class MaxCallScreeningService : CallScreeningService() {
    companion object {
        private const val SCREENING_NOTIFICATION_ID = 4102
    }

    override fun onScreenCall(callDetails: Call.Details) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            callDetails.callDirection != Call.Details.DIRECTION_INCOMING
        ) {
            respondToCall(callDetails, CallResponse.Builder().build())
            return
        }

        val handleNumber = callDetails.handle?.schemeSpecificPart
        val callerDisplayName = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            callDetails.callerDisplayName
        } else {
            null
        }

        // Only emit screening event if InCallService isn't already managing this device's dialer role
        if (!AndroidRoleAndPermissionHelper.isDialerRoleHeld(this)) {
            val info = CallStateRegistry.notifyScreeningCall(
                callerNumber = handleNumber,
                callerName = callerDisplayName,
            )
            postScreeningNotification(info)
        }

        // Always allow the call to ring normally while waiting for explicit user permission
        val response = CallResponse.Builder()
            .setDisallowCall(false)
            .setRejectCall(false)
            .setSkipCallLog(false)
            .setSkipNotification(false)
            .build()
        respondToCall(callDetails, response)
    }

    private fun postScreeningNotification(info: TrackedCallInfo) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java) ?: return
            val channel = NotificationChannel(
                MaxInCallService.CHANNEL_ID,
                "Incoming Call Permission Alerts",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Alerts you to incoming cellular calls detected by MAX AI."
            }
            nm.createNotificationChannel(channel)
        }

        val callerDisplay = when {
            !info.callerName.isNullOrBlank() && !info.callerNumber.isNullOrBlank() ->
                "${info.callerName} (${info.callerNumber})"
            !info.callerName.isNullOrBlank() -> info.callerName
            !info.callerNumber.isNullOrBlank() -> info.callerNumber
            else -> "Incoming Call"
        }

        val launchIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(MainActivity.EXTRA_OPEN_CALL_PERMISSION, true)
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            1,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(this, MaxInCallService.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.sym_call_incoming)
            .setContentTitle("MAX AI detected an incoming call")
            .setContentText("$callerDisplay · Tap to review (screening mode)")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        try {
            getSystemService(NotificationManager::class.java)
                ?.notify(SCREENING_NOTIFICATION_ID, notification)
        } catch (_: Throwable) {
            // Safe no-op if notification permission is not granted
        }
    }
}
