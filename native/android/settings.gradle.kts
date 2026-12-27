// The Android app (plan/2.51.md). `kit` is plain Kotlin and builds and runs without Android's tools.
// Google's server is asked only for what is Google's, so the kit builds where it can't be reached.
// Maven Central turns GitHub's machines away at times (429), and one file it refused for an hour. There Google's copy of it is asked first.
pluginManagement {
  fun RepositoryHandler.central() { if (System.getenv("CI") != null) maven("https://maven-central.storage-download.googleapis.com/maven2/") }
  repositories { google { content { includeGroupByRegex("(com\\.android|com\\.google|androidx).*") } }; central(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement {
  fun RepositoryHandler.central() { if (System.getenv("CI") != null) maven("https://maven-central.storage-download.googleapis.com/maven2/") }
  repositories { google { content { includeGroupByRegex("(com\\.android|com\\.google|androidx).*") } }; central(); mavenCentral() } }
rootProject.name = "chromesthesia-android"
include(":kit")
// The app asks for them, so it is there only where they are.
if (System.getenv("ANDROID_HOME") != null || file("local.properties").exists()) include(":app")
