import java.io.File
import java.net.URI

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val isReleaseBuild: Boolean = gradle.startParameter.taskNames.any {
    it.contains("release", ignoreCase = true)
}

val rawMaxAppUrl: String = (
    (project.findProperty("MAX_APP_URL") as String?)
        ?: System.getenv("MAX_APP_URL")
        ?: ""
    ).trim()

val ciVersionCode: Int = (
    (project.findProperty("VERSION_CODE") as String?)
        ?: System.getenv("VERSION_CODE")
        ?: "2"
    ).trim().toIntOrNull()?.takeIf { it >= 1 } ?: 2

val ciVersionName: String = (
    (project.findProperty("VERSION_NAME") as String?)
        ?: System.getenv("VERSION_NAME")
        ?: "1.1.0"
    ).trim().ifEmpty { "1.1.0" }

val keystorePath: String = (
    (project.findProperty("ANDROID_KEYSTORE_PATH") as String?)
        ?: System.getenv("ANDROID_KEYSTORE_PATH")
        ?: ""
    ).trim()
val keystorePassword: String = (
    (project.findProperty("ANDROID_KEYSTORE_PASSWORD") as String?)
        ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
        ?: ""
    )
val keyAliasValue: String = (
    (project.findProperty("ANDROID_KEY_ALIAS") as String?)
        ?: System.getenv("ANDROID_KEY_ALIAS")
        ?: ""
    )
val keyPasswordValue: String = (
    (project.findProperty("ANDROID_KEY_PASSWORD") as String?)
        ?: System.getenv("ANDROID_KEY_PASSWORD")
        ?: ""
    )
val hasPersistentKeystore: Boolean =
    keystorePath.isNotEmpty() &&
        File(keystorePath).exists() &&
        keystorePassword.isNotEmpty() &&
        keyAliasValue.isNotEmpty() &&
        keyPasswordValue.isNotEmpty()

fun validateProductionUrl(candidate: String, requireNonEmpty: Boolean) {
    if (candidate.isEmpty()) {
        if (requireNonEmpty) {
            throw GradleException(
                "MAX_APP_URL is required for release builds. Pass -PMAX_APP_URL=\"https://your-production-domain\"."
            )
        }
        return
    }
    require(candidate.startsWith("https://")) {
        "MAX_APP_URL must start with https:// (received invalid scheme)."
    }
    require(!candidate.contains('"') && !candidate.contains('\\') && !candidate.any { it.isWhitespace() }) {
        "MAX_APP_URL must not contain quotes, backslashes, or whitespace."
    }
    val parsed = try {
        URI(candidate)
    } catch (ex: Exception) {
        throw GradleException("MAX_APP_URL is not a valid URI: ${ex.message}")
    }
    require(parsed.userInfo == null) {
        "MAX_APP_URL must not contain embedded credentials."
    }
    val host = parsed.host?.lowercase()?.trim().orEmpty()
    require(host.isNotEmpty()) {
        "MAX_APP_URL must include a valid hostname."
    }
    val blockedExactHosts = setOf("localhost", "127.0.0.1", "10.0.2.2", "0.0.0.0", "::1", "[::1]")
    require(host !in blockedExactHosts && !host.endsWith(".local")) {
        "MAX_APP_URL must not point to localhost or a local loopback address ($host)."
    }
    val isAiStudioPreviewHost = Regex("^ais-(dev|pre)-[a-z0-9-]+\\..*run\\.app$").matches(host)
    require(!isAiStudioPreviewHost) {
        "MAX_APP_URL must not use a temporary Google AI Studio preview URL ($host). Deploy your app to a permanent HTTPS production URL first."
    }
}

validateProductionUrl(rawMaxAppUrl, requireNonEmpty = isReleaseBuild)

if (isReleaseBuild && !hasPersistentKeystore) {
    throw GradleException(
        "Release builds require persistent signing credentials (ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD)."
    )
}

android {
    namespace = "com.maxai.callassistant"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.maxai.callassistant"
        minSdk = 26
        targetSdk = 35
        versionCode = ciVersionCode
        versionName = ciVersionName

        buildConfigField("String", "MAX_APP_URL", "\"$rawMaxAppUrl\"")
    }

    signingConfigs {
        if (hasPersistentKeystore) {
            create("persistent") {
                storeFile = File(keystorePath)
                storePassword = keystorePassword
                keyAlias = keyAliasValue
                keyPassword = keyPasswordValue
                enableV1Signing = false
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            isDebuggable = true
            if (hasPersistentKeystore) {
                signingConfig = signingConfigs.getByName("persistent")
            }
        }
        release {
            isMinifyEnabled = true
            if (hasPersistentKeystore) {
                signingConfig = signingConfigs.getByName("persistent")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
