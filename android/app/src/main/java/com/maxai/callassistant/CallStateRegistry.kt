package com.maxai.callassistant

import android.telecom.Call
import android.telecom.VideoProfile
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

data class TrackedCallInfo(
    val callId: String,
    val callerName: String?,
    val callerNumber: String?,
    val source: String,
    val detectedAt: Long,
    val hasAudioBridge: Boolean,
)

/**
 * Thread-safe registry mapping active Android Telecom Call objects to MAX call IDs.
 * Enforces atomic duplicate-answer and duplicate-decline prevention per callId.
 * Zero call audio is ever recorded or stored here.
 */
object CallStateRegistry {
    interface Listener {
        fun onIncomingCall(info: TrackedCallInfo)
        fun onCallEnded(callId: String)
    }

    private val callObjects = ConcurrentHashMap<String, Call>()
    private val callIdsByInstance = ConcurrentHashMap<Call, String>()
    private val callInfoMap = ConcurrentHashMap<String, TrackedCallInfo>()
    private val answerLocks = ConcurrentHashMap<String, AtomicBoolean>()
    private val declineLocks = ConcurrentHashMap<String, AtomicBoolean>()
    private val listeners = ConcurrentHashMap.newKeySet<Listener>()
    @Volatile
    private var latestPendingIncomingCall: TrackedCallInfo? = null

    fun addListener(listener: Listener) {
        listeners.add(listener)
    }

    fun removeListener(listener: Listener) {
        listeners.remove(listener)
    }

    fun getLatestPendingIncomingCall(): TrackedCallInfo? = latestPendingIncomingCall

    fun registerTelecomCall(
        call: Call,
        callerName: String?,
        callerNumber: String?,
        hasAudioBridge: Boolean,
    ): TrackedCallInfo {
        val existingId = callIdsByInstance[call]
        if (existingId != null) {
            callInfoMap[existingId]?.let { return it }
        }

        val callId = "max-call-${UUID.randomUUID()}"
        val info = TrackedCallInfo(
            callId = callId,
            callerName = callerName?.takeIf { it.isNotBlank() }?.take(120),
            callerNumber = callerNumber?.takeIf { it.isNotBlank() }?.take(48),
            source = "android_in_call_service",
            detectedAt = System.currentTimeMillis(),
            hasAudioBridge = hasAudioBridge,
        )

        callObjects[callId] = call
        callIdsByInstance[call] = callId
        callInfoMap[callId] = info
        answerLocks[callId] = AtomicBoolean(false)
        declineLocks[callId] = AtomicBoolean(false)
        latestPendingIncomingCall = info

        listeners.forEach { it.onIncomingCall(info) }
        return info
    }

    fun notifyScreeningCall(callerNumber: String?, callerName: String?): TrackedCallInfo {
        val info = TrackedCallInfo(
            callId = "max-screen-${UUID.randomUUID()}",
            callerName = callerName?.takeIf { it.isNotBlank() }?.take(120),
            callerNumber = callerNumber?.takeIf { it.isNotBlank() }?.take(48),
            source = "android_call_screening",
            detectedAt = System.currentTimeMillis(),
            hasAudioBridge = false,
        )
        latestPendingIncomingCall = info
        listeners.forEach { it.onIncomingCall(info) }
        return info
    }

    fun unregisterTelecomCall(call: Call) {
        val callId = callIdsByInstance.remove(call) ?: return
        callObjects.remove(callId)
        callInfoMap.remove(callId)
        answerLocks.remove(callId)
        declineLocks.remove(callId)
        if (latestPendingIncomingCall?.callId == callId) {
            latestPendingIncomingCall = null
        }
        listeners.forEach { it.onCallEnded(callId) }
    }

    fun getPendingOrActiveCall(callId: String): Call? = callObjects[callId]

    /**
     * Permission-gated answer executed ONLY after explicit user confirmation in UI.
     * Uses an AtomicBoolean lock to prevent duplicate answer requests.
     */
    fun answerCallOnce(callId: String): Pair<Boolean, String?> {
        val call = callObjects[callId]
            ?: return false to "Call is no longer active or managed by Android InCallService."

        val lock = answerLocks.getOrPut(callId) { AtomicBoolean(false) }
        if (!lock.compareAndSet(false, true)) {
            return false to "Answer request already submitted for this call."
        }
        if (declineLocks[callId]?.get() == true) {
            return false to "Call was already declined."
        }

        return try {
            call.answer(VideoProfile.STATE_AUDIO_ONLY)
            if (latestPendingIncomingCall?.callId == callId) {
                latestPendingIncomingCall = null
            }
            true to null
        } catch (ex: SecurityException) {
            lock.set(false)
            false to "Android denied permission to answer call: ${ex.message}"
        } catch (ex: Throwable) {
            lock.set(false)
            false to "Failed to answer call: ${ex.message}"
        }
    }

    fun declineCallOnce(callId: String): Pair<Boolean, String?> {
        val call = callObjects[callId]
            ?: return false to "Call is no longer active."

        val lock = declineLocks.getOrPut(callId) { AtomicBoolean(false) }
        if (!lock.compareAndSet(false, true)) {
            return false to "Decline request already submitted for this call."
        }

        return try {
            call.reject(false, null)
            if (latestPendingIncomingCall?.callId == callId) {
                latestPendingIncomingCall = null
            }
            true to null
        } catch (ex: Throwable) {
            lock.set(false)
            false to "Failed to decline call: ${ex.message}"
        }
    }

    fun endCall(callId: String): Pair<Boolean, String?> {
        val call = callObjects[callId] ?: return false to "Call is no longer active."
        return try {
            call.disconnect()
            if (latestPendingIncomingCall?.callId == callId) {
                latestPendingIncomingCall = null
            }
            true to null
        } catch (ex: Throwable) {
            false to "Failed to disconnect call: ${ex.message}"
        }
    }
}
