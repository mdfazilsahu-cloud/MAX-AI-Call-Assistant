# MAX AI – Android Native Call Assistant Host (`android/`)

This Kotlin Android host wraps your deployed MAX AI HTTPS web app inside a hardened `WebView`, connects `window.MAXCallAssistantBridge`, and implements official Android Telecom APIs (`CallScreeningService`, `InCallService` with foreground `phoneCall` notifications, and `RoleManager`).

## Fixing "App not installed" on Android

If installing a newer GitHub Actions `app-debug.apk` shows **"App not installed"**:
- **Root cause:** Without a persistent signing keystore configured in GitHub Secrets, each GitHub Actions run generates a **brand-new ephemeral debug signing key**. Android blocks installing `com.maxai.callassistant` signed by a different certificate over an already-installed copy (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`).
- **One-time fix:** Back up any custom greeting or notes you want to keep, **uninstall** the older MAX AI Call Assistant APK once from your phone, then install the new APK.
- **Permanent fix (keeps user data across all future updates):** Add these 4 **GitHub Repository Secrets** (Settings → Secrets and variables → Actions → Secrets):
  - `ANDROID_KEYSTORE_BASE64` (base64-encoded `.jks`/`.keystore` file)
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`
  Once set, every future cloud build uses the **exact same signing certificate** and advances `versionCode` automatically so updates install smoothly in place.

## Mobile-Only Cloud Build (No Laptop Required)

1. Sync this project to GitHub and verify `android/` and `.github/workflows/android-debug-apk.yml` are present.
2. Open your repo in **Chrome** (or the GitHub app) → **Actions** tab → **Build Android Debug APK** → **Run workflow**.
   - Paste your **permanent deployed `https://` MAX AI production URL** into `max_app_url` (or save it once as GitHub Actions Variable `MAX_APP_URL`).
   - Do **not** use `localhost` or temporary Google AI Studio preview URLs (`ais-dev-*` / `ais-pre-*`) — they return `net::ERR_HTTP_RESPONSE_CODE_FAILURE` inside standalone Android WebViews and are blocked automatically.
   - If left blank for a debug build, the app opens the built-in **Production HTTPS URL (Debug Setup)** screen so you can enter the URL on your phone.
3. Wait **3–6 minutes** for a green checkmark, open the run summary to inspect the automated **`apksigner` / `aapt2` verification report** (package ID `com.maxai.callassistant`, `minSdk=26`, `targetSdk=35`, signing certificate SHA-256, and APK size).
4. Scroll to **Artifacts** → download **`MAX-AI-Call-Assistant-debug-apk`** → extract `app-debug.apk` in your phone's **Files** app → install it.
5. Open the app → **Call Assistant → Android Integration**, grant `ROLE_CALL_SCREENING` and/or `ROLE_DIALER` plus runtime permissions, and keep **Permission Mode** enabled.

## Real Two-Way AI Voice on Normal SIM Calls (Twilio Voice / SIP Relay)

Android 10–15 strictly blocks third-party apps from capturing raw cellular downlink audio or injecting TTS directly into the cellular uplink stream. This project includes a **real, HMAC-verified Twilio Programmable Voice webhook relay** (`server/telephonyRelay.ts`):
1. Deploy MAX AI to a permanent HTTPS server (Cloud Run or similar).
2. Create a Twilio account and buy a voice-capable phone number.
3. Configure the Twilio server environment variables listed in `.env.example` (provider name, Account SID, Auth Token, E.164 phone number, permanent `https://` webhook base URL, and optional owner forwarding number) on your backend — never inside `android/`.
4. In **MAX AI → Call Assistant → Cloud Voice / SIP**, copy the displayed webhook URLs into your Twilio phone number's Voice configuration (HTTP POST).
5. Optionally dial your carrier's conditional forwarding code (shown in the app, e.g. `*61*<number>#` for unanswered calls; `##002#` cancels all forwarding).

**Privacy:** Zero `<Record>` tags are emitted, AI disclosure is spoken on the first greeting, and `X-Twilio-Signature` HMAC verification rejects unauthorized requests.

**Estimated External Costs:** Twilio phone number (~$1–$2+/month depending on country), per-minute voice charges (~$0.0085–$0.04+/min depending on region), any carrier call-forwarding fees, and your HTTPS host + Gemini API usage.

## Verified Toolchain Compatibility
| Component | Version |
| --- | --- |
| JDK | **17** (`temurin`) |
| Gradle | **8.10.2** |
| Android Gradle Plugin (AGP) | **8.7.3** |
| Kotlin Android Plugin | **2.0.21** |
| `applicationId` | `com.maxai.callassistant` |
| `compileSdk` / `targetSdk` | **35** (Android 15) |
| `minSdk` | **26** (Android 8.0) |
| Architectures | Universal (pure Kotlin/Java; no native `.so` restrictions) |

## Honest Limitations
- Direct on-device SIM call-audio capture/injection remains disabled (`MaxCallAudioBridge.isRealCallAudioSupported() == false`) because Android 10–15 prohibits third-party apps from accessing raw call audio.
- Do **not** assume background incoming call detection, APK installation, or Twilio voice forwarding works end-to-end until physically verified on an Android phone with a real call.
