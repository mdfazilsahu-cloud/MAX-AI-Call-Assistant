package com.maxai.callassistant

import android.content.Context
import android.media.AudioManager

/**
 * Honest boundary for Android cellular call-audio routing.
 *
 * IMPORTANT ANDROID OS RESTRICTION:
 * Standard third-party Android applications (even when holding ROLE_DIALER) are NOT
 * granted CAPTURE_AUDIO_OUTPUT or MODIFY_PHONE_STATE. As a result, Android blocks
 * capturing raw caller downlink audio (VOICE_DOWNLINK / VOICE_CALL) into speech recognition
 * and blocks injecting synthesized TTS directly into the cellular uplink stream.
 *
 * Real bidirectional AI call audio requires either:
 *  1. Conditional call forwarding to an authenticated carrier/SIP/Twilio/LiveKit relay backend
 *     (with mandatory AI assistant disclosure to the caller), OR
 *  2. A system-signed OEM/carrier dialer build holding privileged Android permissions.
 *
 * This module intentionally contains ZERO secret call-recording code and NEVER substitutes
 * the local device microphone for live cellular caller audio.
 */
object MaxCallAudioBridge {
    /**
     * Returns true ONLY when a real authenticated telephony media relay is configured
     * and verified. Currently false by default so the UI reports capabilities honestly.
     */
    fun isRealCallAudioSupported(): Boolean = false

    fun getRestrictionReason(): String =
        "Android 10–15 blocks third-party apps from capturing raw cellular call audio " +
            "or injecting TTS directly into the uplink stream. For real two-way AI voice on " +
            "SIM calls, configure the built-in Twilio Voice / SIP relay on your HTTPS backend " +
            "and enable conditional call forwarding."

    /**
     * Safely restores normal call audio to the user's device speaker/earpiece
     * when the user taps "Take Over" in MAX AI.
     */
    fun handoffAudioToUser(context: Context) {
        val audioManager = context.getSystemService(AudioManager::class.java) ?: return
        try {
            audioManager.isMicrophoneMute = false
            audioManager.mode = AudioManager.MODE_IN_CALL
        } catch (_: Throwable) {
            // Best-effort audio restoration; never crash during handoff
        }
    }
}
