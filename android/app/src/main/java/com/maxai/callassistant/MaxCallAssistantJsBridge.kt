package com.maxai.callassistant

import android.content.Context
import android.os.Build
import android.webkit.JavascriptInterface
import org.json.JSONObject

/**
 * Hardened JavascriptInterface exposed exclusively to the trusted MAX AI HTTPS origin
 * inside MainActivity's WebView. Serializes all responses as JSON strings for the
 * thin injected window.MAXCallAssistantBridge adapter.
 */
class MaxCallAssistantJsBridge(
    private val context: Context,
    private val onRequestPermission: (String, String) -> Unit,
    private val onRequestRole: (String, String) -> Unit,
) {
    private val bridgeVersion = "1.0.0"

    @JavascriptInterface
    fun getCapabilitiesJson(): String {
        val perms = JSONObject()
        AndroidRoleAndPermissionHelper.getPermissionStatusMap(context).forEach { (key, value) ->
            perms.put(key, value)
        }

        val hasTelephony = AndroidRoleAndPermissionHelper.hasTelephonyHardware(context)
        val dialerHeld = AndroidRoleAndPermissionHelper.isDialerRoleHeld(context)
        val screeningHeld = AndroidRoleAndPermissionHelper.isCallScreeningRoleHeld(context)

        return JSONObject().apply {
            put("version", bridgeVersion)
            put("androidApiLevel", Build.VERSION.SDK_INT)
            put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
            put("hasTelephonyHardware", hasTelephony)
            put("dialerRoleHeld", dialerHeld)
            put("callScreeningRoleHeld", screeningHeld)
            put("supportsInCallAudio", MaxCallAudioBridge.isRealCallAudioSupported())
            put("supportsCallScreening", screeningHeld || dialerHeld)
            put("supportsAnswerControl", dialerHeld)
            put("supportsCallerId", dialerHeld || screeningHeld)
            put("audioRestrictionNote", MaxCallAudioBridge.getRestrictionReason())
            put("permissions", perms)
        }.toString()
    }

    @JavascriptInterface
    fun answerCallJson(callId: String): String {
        val (ok, err) = CallStateRegistry.answerCallOnce(callId.trim())
        return JSONObject().apply {
            put("ok", ok)
            if (err != null) put("error", err)
        }.toString()
    }

    @JavascriptInterface
    fun declineCallJson(callId: String): String {
        val (ok, err) = CallStateRegistry.declineCallOnce(callId.trim())
        return JSONObject().apply {
            put("ok", ok)
            if (err != null) put("error", err)
        }.toString()
    }

    @JavascriptInterface
    fun endCallJson(callId: String): String {
        val (ok, err) = CallStateRegistry.endCall(callId.trim())
        return JSONObject().apply {
            put("ok", ok)
            if (err != null) put("error", err)
        }.toString()
    }

    @JavascriptInterface
    fun handoffToUserJson(callId: String): String {
        val activeCall = CallStateRegistry.getPendingOrActiveCall(callId.trim())
        if (activeCall == null) {
            return JSONObject().apply {
                put("ok", false)
                put("error", "No active native call found for handoff.")
            }.toString()
        }
        MaxCallAudioBridge.handoffAudioToUser(context)
        return JSONObject().apply {
            put("ok", true)
        }.toString()
    }

    @JavascriptInterface
    fun requestPermissionAsync(requestId: String, androidConstant: String) {
        if (!AndroidRoleAndPermissionHelper.managedPermissions.contains(androidConstant)) {
            return
        }
        onRequestPermission(requestId, androidConstant)
    }

    @JavascriptInterface
    fun requestRoleAsync(requestId: String, roleType: String) {
        if (roleType != "dialer" && roleType != "call_screening") {
            return
        }
        onRequestRole(requestId, roleType)
    }

    @JavascriptInterface
    fun getPendingIncomingCallJson(): String {
        val info = CallStateRegistry.getLatestPendingIncomingCall() ?: return "null"
        return JSONObject().apply {
            put("callId", info.callId)
            info.callerName?.let { put("callerName", it) }
            info.callerNumber?.let { put("callerNumber", it) }
            put("source", info.source)
            put("detectedAt", info.detectedAt)
            put("hasAudioBridge", info.hasAudioBridge)
        }.toString()
    }

    @JavascriptInterface
    fun openAppSettings() {
        AndroidRoleAndPermissionHelper.openAppSettings(context)
    }
}
