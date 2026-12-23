package com.maxai.callassistant

import android.os.Build
import android.telecom.Call
import android.telecom.CallScreeningService

/**
 * Official Android CallScreeningService (requires Android 10+ ROLE_CALL_SCREENING).
 * Detects incoming cellular calls and reports caller metadata to MAX AI.
 * Strictly NEVER blocks, silences, rejects, or auto-answers calls.
 */
class MaxCallScreeningService : CallScreeningService() {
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
            CallStateRegistry.notifyScreeningCall(
                callerNumber = handleNumber,
                callerName = callerDisplayName,
            )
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
}
