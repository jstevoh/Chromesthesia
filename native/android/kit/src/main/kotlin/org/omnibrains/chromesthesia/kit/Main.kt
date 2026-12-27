package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.omnibrains.chromesthesia.kit.ask.askEngine
import org.omnibrains.chromesthesia.kit.ask.askFiles
import org.omnibrains.chromesthesia.kit.ask.askLegend
import org.omnibrains.chromesthesia.kit.ask.askLook
import org.omnibrains.chromesthesia.kit.ask.askMidi
import org.omnibrains.chromesthesia.kit.ask.askPatches
import kotlin.system.exitProcess

/** The kit from the command line, for scripts/android-kit-check.mjs: a question a line, an answer a line. The app has no use for it. */
fun main(args: Array<String>) {
  val ask: (JsonObject) -> JsonElement = when (args.singleOrNull()) {
    "engine" -> ::askEngine
    "legend" -> ::askLegend
    "midi" -> ::askMidi
    "files" -> ::askFiles
    "look" -> ::askLook
    "patches" -> ::askPatches
    else -> { System.err.println("kit engine | legend | midi | files | look | patches"); exitProcess(2) }
  }
  val out = System.out.bufferedWriter()
  for (line in System.`in`.bufferedReader().lineSequence()) {
    // One that fails is one wrong answer; the others are still asked.
    val answer = try { ask(Json.parseToJsonElement(line).jsonObject) } catch (e: Exception) { fault("$e") }
    out.write(answer.toString())
    out.newLine()
  }
  out.flush()
}

internal fun fault(why: String) = JsonObject(mapOf("error" to JsonPrimitive(why)))
