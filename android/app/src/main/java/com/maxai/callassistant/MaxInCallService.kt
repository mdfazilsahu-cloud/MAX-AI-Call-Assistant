package com.maxai.callassistant

import android.content.Intent
import android.os.Build
import android.telecom.Call
import android.telecom.InCallService

/**
 * Official Android InCallService (active ONLY when the user grants ROLE_DIALER).
 * Tracks real incoming cellular calls and registers them in CallStateRegistry so
 * MAX AI can display the explicit "Allow MAX to Answer" / "Decline" permission screen.
 *
 * Strictly NEVER answers a call automatically and NEVER records call audio.
 */
class MaxInCallService : InCallService() {
    private val callbacks = mutableMapOf<Call, Call.Callback>()

    override fun onCallAdded(call: Call) {
        super.onCallAdded(call)

        val callback = object : Call.Callback() {
            override fun onStateChanged(updatedCall: Call, state: Int) {
                if (state == Call.STATE_DISCONNECTED) {
                    CallStateRegistry.unregisterTelecomCall(updatedCall)
                    callbacks.remove(updatedCall)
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
            CallStateRegistry.registerTelecomCall(
                call = call,
                callerName = name,
                callerNumber = number,
                hasAudioBridge = MaxCallAudioBridge.isRealCallAudioSupported(),
            )

            // Bring MAX AI forward so the user sees the explicit permission prompt
            val launchIntent = Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra(MainActivity.EXTRA_OPEN_CALL_PERMISSION, true)
            }
            try {
                startActivity(launchIntent)
            } catch (_: Throwable) {
                // Some OEM ROMs restrict background launches unless ROLE_DIALER is actively held
            }
        }
    }

    override fun onCallRemoved(call: Call) {
        super.onCallRemoved(call)
        callbacks.remove(call)?.let { call.unregisterCallback(it) }
        CallStateRegistry.unregisterTelecomCall(call)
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
        super.onDestroy()
    }
}
