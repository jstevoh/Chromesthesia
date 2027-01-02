package org.omnibrains.chromesthesia.kit.ask

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import org.omnibrains.chromesthesia.kit.Drone
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.Parameter
import org.omnibrains.chromesthesia.kit.Patch
import org.omnibrains.chromesthesia.kit.PathMaker
import org.omnibrains.chromesthesia.kit.ScanPath
import org.omnibrains.chromesthesia.kit.StepSequence
import org.omnibrains.chromesthesia.kit.asJsonBoolean
import org.omnibrains.chromesthesia.kit.asJsonNumber
import org.omnibrains.chromesthesia.kit.asJsonString
import org.omnibrains.chromesthesia.kit.drone
import org.omnibrains.chromesthesia.kit.fault
import org.omnibrains.chromesthesia.kit.grouped
import org.omnibrains.chromesthesia.kit.isJsonBoolean
import org.omnibrains.chromesthesia.kit.isMoved
import org.omnibrains.chromesthesia.kit.keepingDrone
import org.omnibrains.chromesthesia.kit.load
import org.omnibrains.chromesthesia.kit.matches
import org.omnibrains.chromesthesia.kit.named
import org.omnibrains.chromesthesia.kit.play
import org.omnibrains.chromesthesia.kit.plays
import org.omnibrains.chromesthesia.kit.sequence
import org.omnibrains.chromesthesia.kit.setDrone
import org.omnibrains.chromesthesia.kit.sound
import kotlin.math.abs
import kotlin.math.max

/** The baseline parameter values left by loading an empty patch, computed once. */
private val plainNumbers: Map<String, List<Double>> by lazy {
  Engine(48000.0).use { plain ->
    plain.load(Patch(name = "", fields = emptyMap()))
    Parameter.all.associate { p -> p.key to List(p.count) { plain[p, it] } }
  }
}

/** The browser, drones and sequences, asked by scripts/android-kit-check.mjs. */
internal fun askPatches(question: JsonObject): JsonElement = when (question.getValue("ask").jsonPrimitive.content) {
  "shipped" -> buildJsonArray {
    for ((heading, all) in Patch.grouped(Patch.shipped)) {
      addJsonArray {
        add(heading)
        addJsonArray {
          for (patch in all) {
            addJsonArray {
              add(patch.name)
              add(patch.plays)
              add(patch.trim)
            }
          }
        }
      }
    }
  }
  "search" -> {
    val text = question.getValue("text").jsonPrimitive.content
    buildJsonArray {
      for (patch in Patch.shipped) {
        if (patch.matches(text)) add(patch.name)
      }
    }
  }
  "play" -> play(question)
  "path" -> JsonArray(PathMaker.of(question.getValue("maker"))!!.formulas.map(::JsonPrimitive))
  "spelled" -> JsonPrimitive(ScanPath.spelled(question.getValue("text").jsonPrimitive.content))
  else -> fault("no such question")
}

private fun play(question: JsonObject): JsonElement = Engine(48000.0).use { engine ->
  val startName = question.getValue("patch").jsonPrimitive.content
  var patch = Patch.shipped.first { it.name == startName }
  // The app's own order: the engine plays first, then the patch takes the name of what plays.
  engine.load(patch)
  var isDroned = false
  for (rawStep in question.getValue("steps").jsonArray) {
    val step = rawStep.jsonObject
    when {
      step["drone"]?.asJsonString() != null -> {
        val id = step.getValue("drone").jsonPrimitive.content
        val next = Drone.shipped.first { it.id == id }
        engine.play(next, after = if (isDroned) patch.drone else null)
        patch = patch.named(after = next)
        isDroned = true
      }
      step["sequence"]?.asJsonString() != null -> {
        val name = step.getValue("sequence").jsonPrimitive.content
        val next = StepSequence.shipped.first { it.name == name }
        engine.play(next, after = patch.sequence)
        patch = patch.named(after = next)
      }
      step["set"]?.asJsonString() != null -> {
        val key = step.getValue("set").jsonPrimitive.content
        val voice = step.getValue("voice").jsonPrimitive.int
        val to = step.getValue("to").jsonPrimitive.double
        engine[Parameter.named(key), voice] = to
      }
      step["isDroneOn"]?.asJsonBoolean() != null -> {
        engine.setDrone(step.getValue("isDroneOn").jsonPrimitive.boolean)
      }
      step["patch"]?.asJsonString() != null -> {
        val name = step.getValue("patch").jsonPrimitive.content
        patch = Patch.shipped.first { it.name == name }.keepingDrone(of = engine.sound(of = patch))
        engine.load(patch)
      }
    }
  }
  val numbers = buildJsonObject {
    for (p in Parameter.all) {
      val now = List(p.count) { engine[p, it] }
      val usual = plainNumbers.getValue(p.key)
      if (now.indices.any { now[it] != usual[it] }) {
        putJsonArray(p.key) { for (v in now) add(if (v == 0.0) 0.0 else v) }
      }
    }
  }
  val saved = question.getValue("saved").jsonPrimitive.boolean
  buildJsonObject {
    put("numbers", numbers)
    put("drone", patch.drone?.id?.let(::JsonPrimitive) ?: JsonNull)
    put("sequence", patch.sequence?.name?.let(::JsonPrimitive) ?: JsonNull)
    put("isMoved", engine.isMoved(from = patch))
    if (saved) {
      val came = Patch.shipped.first { it.id == patch.id }.fields
      val sound = engine.sound(of = patch).fields
      putJsonObject("changed") {
        for ((key, value) in sound) {
          val before = came[key] ?: JsonPrimitive("none")
          if (!sameJson(before, value)) put(key, value)
        }
      }
    }
  }
}

private fun sameJson(a: JsonElement, b: JsonElement): Boolean = when {
  a is JsonObject && b is JsonObject ->
    a.size == b.size && a.all { (key, value) -> b[key]?.let { sameJson(value, it) } == true }
  a is JsonArray && b is JsonArray ->
    a.size == b.size && a.zip(b).all { (x, y) -> sameJson(x, y) }
  a is JsonNull && b is JsonNull -> true
  a.asJsonString() != null && b.asJsonString() != null -> a.asJsonString() == b.asJsonString()
  a.isJsonBoolean() && b.isJsonBoolean() -> a.asJsonBoolean() == b.asJsonBoolean()
  a.asJsonNumber() != null && b.asJsonNumber() != null -> {
    val x = a.asJsonNumber()!!
    val y = b.asJsonNumber()!!
    abs(x - y) <= 1.5e-6 * max(1.0, abs(x))
  }
  else -> false
}
