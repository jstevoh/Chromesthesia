// The app: screens, speakers, camera. What needs no Android is in ../kit.
// Android's plugin brings a Kotlin of its own, which would be older than the kit's.
buildscript { dependencies { classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.5.0") } }
plugins {
  id("com.android.application") version "9.5.3"
  id("org.jetbrains.kotlin.plugin.compose") version "2.5.0"
}

android {
  namespace = "org.omnibrains.chromesthesia"
  compileSdk { version = release(37) { minorApiLevel = 1 } }
  ndkVersion = "28.2.13676358"
  defaultConfig {
    applicationId = "org.omnibrains.chromesthesia"
    minSdk = 29
    targetSdk = 36
    versionCode = 1
    versionName = "0.1"
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    // Phones, and the emulator on a PC. Android 10 phones with 32 bits only are few, and the engine wants the other kind.
    ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
    // The engine is always built as for a release: without that, a test version played 1 s of sound in 2.6 s in the emulator, and on a phone it could stutter.
    externalNativeBuild { cmake { arguments += listOf("-DANDROID_STL=c++_shared", "-DCMAKE_BUILD_TYPE=RelWithDebInfo") } }
  }
  externalNativeBuild { cmake { path = file("src/main/cpp/CMakeLists.txt") } }
  buildFeatures { compose = true; prefab = true }
  compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
  // What Google Play gets: without what nobody calls. It is unsigned, because the owner's key is in no repository; -Ptrial signs it
  // as a test version, for an emulator to play the very same code.
  buildTypes.named("release") {
    isMinifyEnabled = true
    isShrinkResources = true
    proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
    if (providers.gradleProperty("trial").isPresent) signingConfig = signingConfigs.getByName("debug")
  }
  testOptions { unitTests.isIncludeAndroidResources = true }
  // The pictures and videos are the Apple app's, where they lie.
  sourceSets["main"].assets.directories.addAll(listOf("../../apple/App/Pictures", "../../apple/App/Videos"))
}
kotlin { jvmToolchain(17) }

dependencies {
  implementation(project(":kit"))
  implementation(platform("androidx.compose:compose-bom:2026.12.00"))
  implementation("androidx.compose.ui:ui")
  implementation("androidx.compose.foundation:foundation")
  implementation("androidx.compose.material3:material3")
  implementation("androidx.activity:activity-compose:1.13.1")
  for (part in listOf("core", "camera2", "lifecycle", "view")) implementation("androidx.camera:camera-$part:1.7.0")
  implementation("com.google.oboe:oboe:1.11.2")
  testImplementation("junit:junit:4.13.2")
  testImplementation("org.robolectric:robolectric:4.18.1")
  testImplementation(platform("androidx.compose:compose-bom:2026.12.00"))
  testImplementation("androidx.compose.ui:ui-test-junit4")
  testImplementation("androidx.test:core:1.7.0")
  testImplementation("androidx.test.ext:junit:1.3.0")
  debugImplementation("androidx.compose.ui:ui-test-manifest")
  androidTestImplementation("androidx.test:runner:1.7.0")
  androidTestImplementation("androidx.test:rules:1.7.0")
  androidTestImplementation("androidx.test:core:1.7.0")
  androidTestImplementation("androidx.test.ext:junit:1.3.0")
}

// The tests of the screens play the real engine: the kit's, built for this machine.
tasks.withType<Test>().configureEach {
  dependsOn(":kit:engine")
  testLogging { exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL; events("passed", "failed", "standard_out"); showStackTraces = true }
  systemProperty("java.library.path", project(":kit").layout.buildDirectory.dir("native").get().asFile.path)
  // Robolectric fetches Android itself when a test first asks for it: settings.gradle.kts says why not from Maven Central.
  if (System.getenv("CI") != null) systemProperty("robolectric.dependency.repo.url", "https://maven-central.storage-download.googleapis.com/maven2")
  systemProperty("pictures", layout.buildDirectory.dir("pictures").get().asFile.path)
}
