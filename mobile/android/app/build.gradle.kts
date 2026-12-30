plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Applied only when the Firebase project file is supplied by the release environment.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

val keystorePath = providers.gradleProperty("KEYSTORE_FILE")
    .orElse(System.getenv("KEYSTORE_FILE") ?: "")
    .get()
val keystorePassword = providers.gradleProperty("KEYSTORE_PASSWORD")
    .orElse(System.getenv("KEYSTORE_PASSWORD") ?: "")
    .get()
val keyAliasValue = providers.gradleProperty("KEY_ALIAS")
    .orElse(System.getenv("KEY_ALIAS") ?: "")
    .get()
val keyPasswordValue = providers.gradleProperty("KEY_PASSWORD")
    .orElse(System.getenv("KEY_PASSWORD") ?: "")
    .get()
val allowDebugSigning = providers.gradleProperty("ALLOW_DEBUG_SIGNING")
    .orElse(System.getenv("ALLOW_DEBUG_SIGNING") ?: "false")
    .get()
    .toBoolean()
val hasReleaseSigning = listOf(keystorePath, keystorePassword, keyAliasValue, keyPasswordValue).all { it.isNotBlank() }
val fypDemo = System.getenv("FYP_ANDROID_DEMO") == "true"
val hasFirebaseAndroidConfig = file("google-services.json").exists()
val isReleaseTaskRequested = gradle.startParameter.taskNames.any { it.contains("release", ignoreCase = true) }

android {
    namespace = "com.pixelmatch.pixelmatch_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.pixelmatch.pixelmatch_mobile"
        if (fypDemo) applicationIdSuffix = ".fyp"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = maxOf(23, flutter.minSdkVersion)
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        create("release") {
            if (hasReleaseSigning) {
                storeFile = file(keystorePath)
                storePassword = keystorePassword
                keyAlias = keyAliasValue
                keyPassword = keyPasswordValue
            }
        }
    }

    buildTypes {
        release {
            if (fypDemo) {
                isMinifyEnabled = false
                isShrinkResources = false
            }
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            } else if (allowDebugSigning || !isReleaseTaskRequested) {
                logger.warn("ALLOW_DEBUG_SIGNING is enabled; this APK must not be distributed.")
                signingConfig = signingConfigs.getByName("debug")
            } else {
                throw GradleException(
                    "Release signing is not configured. Set KEYSTORE_FILE, KEYSTORE_PASSWORD, KEY_ALIAS, and KEY_PASSWORD. " +
                        "Use -PALLOW_DEBUG_SIGNING=true only for local smoke tests."
                )
            }
            if (!hasFirebaseAndroidConfig && !fypDemo && !allowDebugSigning && isReleaseTaskRequested) {
                throw GradleException("google-services.json is required for a production Firebase release build.")
            }
        }
    }
}

flutter {
    source = "../.."
}

dependencies {
    // Theme.MaterialComponents (required by the Stripe Payment Sheet)
    implementation("com.google.android.material:material:1.12.0")
}
