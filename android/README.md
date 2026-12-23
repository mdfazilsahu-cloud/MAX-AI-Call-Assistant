# MAX AI – Android Native Call Assistant Host (`android/`)

This Kotlin Android host wraps the deployed MAX AI HTTPS web application inside a hardened `WebView`, connects `window.MAXCallAssistantBridge`, and implements official Android Telecom APIs (`CallScreeningService`, `InCallService`, and `RoleManager`).

## Mobile-Only Cloud Build (No Laptop Required)

You can build and download the debug APK **entirely from your Android phone** using the included GitHub Actions workflow (`.github/workflows/android-debug-apk.yml`).

### Step 1: Sync this project to GitHub
1. In Google AI Studio, open the **GitHub** option (push/sync your project to a GitHub repository).
2. Confirm that both `android/` and `.github/workflows/android-debug-apk.yml` appear in your GitHub repository.

### Step 2: Run the Cloud Build on Your Phone
1. Open your GitHub repository in **Chrome on Android** (or the **GitHub** Android app).
2. Tap the **Actions** tab.
3. Select **Build Android Debug APK**.
4. Tap **Run workflow**.
   - Leave `max_app_url` blank to use the default deployed HTTPS URL, **or** paste your own deployed `https://` MAX AI URL.
5. Wait roughly **3–6 minutes** until the workflow shows a green checkmark (`Success`).

> **Note:** The APK is **not** built yet until this GitHub Actions workflow actually succeeds with a green checkmark.

### Step 3: Download & Install the APK on Your Android Phone
1. Tap the completed workflow run → scroll to **Artifacts**.
2. Tap **`MAX-AI-Call-Assistant-debug-apk`** to download the ZIP file to your phone (GitHub requires you to be signed in).
3. Open your phone's **Files** app → **Downloads** → tap the downloaded `.zip` file → **Extract** to get **`app-debug.apk`**.
4. Tap **`app-debug.apk`**.
   - If Android asks, tap **Settings** → turn on **Allow from this source** for your Files app, then go back and tap **Install**.
5. *(Security Tip)* You may see a Google Play Protect prompt because this is a personal debug APK not downloaded from the Play Store — verify the SHA-256 checksum printed in the GitHub Actions run summary if desired.

### Step 4: Configure Permissions & Roles Inside the App
1. Open **MAX AI Call Assistant** on your phone.
2. Go to **Calls → Android Integration**.
3. Tap **Request Call Screening Role** (`ROLE_CALL_SCREENING`) and/or **Request Default Dialer Role** (`ROLE_DIALER`).
4. Grant the runtime permissions (`READ_PHONE_STATE`, `READ_CALL_LOG`, `ANSWER_PHONE_CALLS`, `RECORD_AUDIO`, `POST_NOTIFICATIONS`).
5. Enable **MAX Call Assistant** (Permission Mode stays locked ON by default).
6. Call your phone from another number to test the **Allow MAX to Answer** / **Decline** permission screen.

---

## Verified Toolchain Compatibility
| Component | Version |
| --- | --- |
| JDK | **17** (`temurin`) |
| Gradle | **8.10.2** |
| Android Gradle Plugin (AGP) | **8.7.3** |
| Kotlin Android Plugin | **2.0.21** |
| `compileSdk` / `targetSdk` | **35** (Android 15) |
| `minSdk` | **26** (Android 8.0) |

## Security & Privacy Guarantees
- The cloud workflow uses **read-only permissions** (`permissions: contents: read`) and **never accesses or exposes any API keys** (Gemini/OpenAI keys, `.env` files, etc.).
- All AI calls stay safely on your deployed HTTPS backend server.
- An automated security check inside the workflow fails the build if any potential API key is detected under `android/`.
- Zero secret call recording is implemented, and `MAX_APP_URL` is strictly validated to require `https://`.

## Honest Android Limitations
- **Third-Party Cellular Call Audio Restriction (Android 10–15):** Standard third-party apps (even holding `ROLE_DIALER`) are **not** granted privileged `CAPTURE_AUDIO_OUTPUT` or `MODIFY_PHONE_STATE`. Android blocks capturing raw downlink caller audio into speech recognition and blocks injecting TTS directly into the cellular uplink stream.
- `MaxCallAudioBridge.isRealCallAudioSupported()` intentionally returns `false` until a carrier/SIP/Twilio/LiveKit telephony relay (or system-signed OEM dialer) is connected and verified on a physical Android phone.
- Do **not** assume cellular call answering or call-audio AI conversation works until verified on a compatible physical Android device.
