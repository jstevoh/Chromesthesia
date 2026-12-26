package org.omnibrains.chromesthesia.kit.ask

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.add
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.Parameter
import org.omnibrains.chromesthesia.kit.fault
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Base64

/** One question of scripts/android-kit-check.mjs, whose top says how they look. */
internal fun askEngine(question: JsonObject): JsonElement = when (question.getValue("ask").jsonPrimitive.content) {
  "numbers" -> buildJsonArray {
    for (p in Parameter.all) addJsonArray { add(p.id); add(p.key); add(p.count); add(p.min); add(p.max); add(p.usual) }
  }
  "play" -> Engine(48000.0).use { play(it, question) }
  else -> fault("no such question")
}

private fun play(engine: Engine, question: JsonObject): JsonElement {
  val (width, height) = question.getValue("size").jsonArray.map { it.jsonPrimitive.int }
  engine.setPicture(Base64.getDecoder().decode(question.getValue("rgba").jsonPrimitive.content), width, height)
  var trouble: String? = null
  engine.together(fresh = true) {
    for (one in question.getValue("set").jsonArray) {
      val (key, voice, value) = one.jsonArray.map { it.jsonPrimitive }
      engine[Parameter.named(key.content), voice.int] = value.double
    }
    question.getValue("formulas").jsonArray.forEachIndexed { axis, formula ->
      engine.setFormula(Engine.Axis.entries[axis], formula.jsonPrimitive.content)?.let { trouble = it }
    }
  }
  trouble?.let { return fault(it) }
  engine.setPlaying(true)
  val frames = question.getValue("frames").jsonPrimitive.int
  val left = FloatArray(480)
  val right = FloatArray(480)
  val sound = ByteBuffer.allocate(frames * 8).order(ByteOrder.LITTLE_ENDIAN)
  repeat(frames / 480) {
    engine.render(left, right)
    for (n in left.indices) sound.putFloat(left[n]).putFloat(right[n])
  }
  return JsonPrimitive(Base64.getEncoder().encodeToString(sound.array()))
}
