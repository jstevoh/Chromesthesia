// The Android app (plan/2.51.md). `kit` is plain Kotlin and builds and runs without Android's tools.
pluginManagement { repositories { mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { mavenCentral() } }
rootProject.name = "chromesthesia-android"
include(":kit")
