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

android {
    namespace = "com.maxai.callassistant"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.maxai.callassistant"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "MAX_APP_URL", "\"$rawMaxAppUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            isDebuggable = true
        }
        release {
            isMinifyEnabled = true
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
