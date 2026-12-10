plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Aktifkan plugin Firebase secara otomatis jika file google-services.json sudah ditaruh di folder app/
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

val githubAppUrl: String = (project.findProperty("GITHUB_APP_URL") as String?)
    ?: "https://idhamkhalid24.github.io/modern_kasir/"
val githubVersionUrl: String = (project.findProperty("GITHUB_VERSION_URL") as String?)
    ?: "https://idhamkhalid24.github.io/modern_kasir/version.json"

android {
    namespace = "com.modernkasir.aji"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.modernkasir.aji"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "GITHUB_APP_URL", "\"$githubAppUrl\"")
        buildConfigField("String", "GITHUB_VERSION_URL", "\"$githubVersionUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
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

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.webkit:webkit:1.12.1")

    // Firebase Cloud Messaging (Push Notification)
    implementation(platform("com.google.firebase:firebase-bom:33.6.0"))
    implementation("com.google.firebase:firebase-messaging-ktx")
}
