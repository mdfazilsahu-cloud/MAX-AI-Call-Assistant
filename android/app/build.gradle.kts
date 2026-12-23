plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val rawMaxAppUrl: String = (project.findProperty("MAX_APP_URL") as String?)?.trim()
    ?: "https://ais-pre-aqa2l2d6wrpo36b43z7mtw-285465128119.asia-northeast1.run.app"

require(rawMaxAppUrl.startsWith("https://")) {
    "MAX_APP_URL must start with https:// (got invalid URL scheme)."
}
require(!rawMaxAppUrl.contains('"') && !rawMaxAppUrl.contains('\\') && !rawMaxAppUrl.any { it.isWhitespace() }) {
    "MAX_APP_URL must not contain quotes, backslashes, or whitespace."
}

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
