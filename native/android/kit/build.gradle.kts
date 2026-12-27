import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
  kotlin("jvm") version "2.5.0"
  application
}

dependencies {
  // A patch's fields are JSON, and the app reads and gives them.
  api("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
  testImplementation(kotlin("test"))
}

// Android's tools ask for Java 17; a newer one builds the same.
kotlin { compilerOptions { jvmTarget = JvmTarget.JVM_17 } }
java { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }

// The shared JSON stays where the Apple app has it: scripts/native/resources.mjs keeps it equal to the web's.
val shared = file("../../apple/ChromaKit/Sources/ChromaKit/Resources")
tasks.processResources { from(shared) { into("chromesthesia"); include("*.json", "third-party.txt") } }

// The engine for the machine this runs on, so that the kit can be tried without a phone. The app builds its own with Android's compiler.
val library = layout.buildDirectory.dir("native")
val engine = tasks.register<Exec>("engine") {
  inputs.dir("../jni"); inputs.dir("../../core/src"); inputs.dir("../../core/include")
  outputs.dir(library)
  val to = library.get().asFile.path
  commandLine("sh", "-c", "cmake -S ../jni -B '$to' -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER=clang++ -DJAVA_HOME='${System.getProperty("java.home")}' > /dev/null && cmake --build '$to' --parallel 4 > /dev/null")
}
application { mainClass = "org.omnibrains.chromesthesia.kit.MainKt"; applicationName = "kit" }
distributions.main { contents { from(engine) { include("libchroma.*"); into("lib") } } }
tasks.startScripts {
  // The library lies beside the jars, wherever the folder is put: APP_HOME is known only when the script runs.
  defaultJvmOpts = listOf("-Djava.library.path=APP_HOME/lib", "--enable-native-access=ALL-UNNAMED")
  doLast { unixScript.writeText(unixScript.readText().replace("=APP_HOME/lib", "='\"\$APP_HOME\"'/lib")) }
}
tasks.test { dependsOn(engine); systemProperty("java.library.path", library.get().asFile.path); useJUnitPlatform() }
