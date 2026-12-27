// The Android app (plan/2.51.md). `kit` is plain Kotlin and builds and runs without Android's tools.
// Google's server is asked only for what is Google's, so the kit builds where it can't be reached.
pluginManagement { repositories { google { content { includeGroupByRegex("(com\\.android|com\\.google|androidx).*") } }; mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google { content { includeGroupByRegex("(com\\.android|com\\.google|androidx).*") } }; mavenCentral() } }
rootProject.name = "chromesthesia-android"
include(":kit")
// The app asks for them, so it is there only where they are.
if (System.getenv("ANDROID_HOME") != null || file("local.properties").exists()) include(":app")
