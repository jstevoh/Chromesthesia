package org.omnibrains.chromesthesia.kit.ask

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import org.omnibrains.chromesthesia.kit.MidiKey
import org.omnibrains.chromesthesia.kit.MidiKnobs
import org.omnibrains.chromesthesia.kit.MidiTable
import org.omnibrains.chromesthesia.kit.fault

/** One question of scripts/android-kit-check.mjs, whose top says how they look. */
internal fun askMidi(question: JsonObject): JsonElement = when (question.getValue("ask").jsonPrimitive.content) {
  "turns" -> turns(question)
  "key" -> key(question)
  else -> fault("no such question")
}

private fun turns(question: JsonObject): JsonElement {
  val targets = MidiTable.web.targets
  val knobs = if (question.getValue("bound").jsonPrimitive.boolean) MidiKnobs() else MidiKnobs(emptyMap())
  val steps = question["steps"]?.jsonObject?.mapValues { it.value.jsonPrimitive.double } ?: emptyMap()
  val values = question.getValue("start").jsonObject.mapValues { it.value.jsonPrimitive.double }.toMutableMap()
  val answered = mutableListOf<Pair<Map<String, Double>, List<String>>>()

  for (element in question.getValue("lines").jsonArray) {
    val line = element.jsonObject
    val set = mutableMapOf<String, Double>()
    val learn = line["learn"]?.jsonPrimitive?.contentOrNull
    val free = line["free"]?.jsonPrimitive?.contentOrNull
    val move = line["move"]?.jsonPrimitive?.contentOrNull
    when {
      learn != null -> knobs.learning = learn
      free != null -> knobs.bind(free, null)
      move != null -> {
        val to = line["to"]?.jsonPrimitive?.doubleOrNull
        if (to != null) values[move] = to else values.remove(move)
      }
      else -> {
        knobs.turn(
          cc = line.getValue("cc").jsonPrimitive.int,
          channel = line.getValue("ch").jsonPrimitive.int,
          data = line.getValue("data").jsonPrimitive.int,
          among = targets,
          steps = steps,
          value = { values[it.id] },
          set = { target, next -> set[target.id] = next },
        )
        values.putAll(set)
      }
    }
    val waiting = targets.filter { target -> values[target.id]?.let { knobs.isWaiting(target, it) } == true }.map { it.id }
    answered.add(set to waiting)
  }

  return buildJsonObject {
    putJsonArray("lines") {
      for ((set, waiting) in answered) {
        add(buildJsonObject {
          putJsonObject("set") { for ((id, value) in set) put(id, value) }
          putJsonArray("waiting") { for (id in waiting) add(id) }
        })
      }
    }
    putJsonObject("bindings") {
      for ((id, binding) in knobs.bindings) {
        putJsonObject(id) {
          put("cc", binding.cc)
          put("ch", binding.channel)
        }
      }
    }
  }
}

private fun key(question: JsonObject): JsonElement {
  val held = question.getValue("held").jsonArray.map { it.jsonPrimitive.int }
  val pressed = question.getValue("pressed").jsonPrimitive.int
  val key = MidiKey.from(held, pressed)
  return buildJsonObject {
    put("root", key.root)
    put("scale", key.scale)
    put("freq", key.hertz)
  }
}
