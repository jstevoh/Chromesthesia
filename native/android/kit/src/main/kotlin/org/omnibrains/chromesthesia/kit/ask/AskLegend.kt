package org.omnibrains.chromesthesia.kit.ask

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.omnibrains.chromesthesia.kit.Legend
import org.omnibrains.chromesthesia.kit.NamePlaces
import org.omnibrains.chromesthesia.kit.fault

/** One question of scripts/android-kit-check.mjs, whose top says how they look. */
internal fun askLegend(question: JsonObject): JsonElement = when (question.getValue("ask").jsonPrimitive.content) {
  "arcs" -> answerArcs(question)
  "words" -> answerWords(question)
  "names" -> answerNames(question)
  else -> fault("no such question")
}

private fun answerArcs(question: JsonObject): JsonElement {
  val wheel = question.getValue("wheel").jsonPrimitive.content
  val scaleName = question["scale"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.content
  val root = question.getValue("root").jsonPrimitive.int
  val arcs = Legend.arcs(wheel = wheel, scale = Legend.scale(scaleName, root), root = root)
  return buildJsonArray {
    for (arc in arcs) addJsonArray {
      add(arc.note)
      add(arc.from)
      add(arc.to)
    }
  }
}

private fun answerWords(question: JsonObject): JsonElement {
  val legend = Legend(
    frequency = question.getValue("frequency").jsonArray.map { it.jsonPrimitive.content },
    amplitude = question.getValue("amplitude").jsonArray.map { it.jsonPrimitive.content },
    enabled = question.getValue("enabled").jsonArray.map { it.jsonPrimitive.boolean },
    pitchMode = question.getValue("pitchMode").jsonPrimitive.content,
    semis = question.getValue("pitchModSemis").jsonPrimitive.double,
    freqMod = question.getValue("freqMod").jsonPrimitive.double,
    freqRange = question.getValue("freqRange").jsonPrimitive.double,
    wheel = question.getValue("hueWheel").jsonPrimitive.content,
  )
  return buildJsonObject {
    put("kind", legend.kind.wire)
    put("trait", legend.trait)
    put("pitch", legend.pitch)
    put("loud", legend.loud)
  }
}

private fun boxOf(array: JsonArray): NamePlaces.Box {
  val values = array.map { it.jsonPrimitive.double }
  return NamePlaces.Box(values[0], values[1], values[2], values[3])
}

private fun answerNames(question: JsonObject): JsonElement {
  val clear = question.getValue("clear").jsonArray.map { boxOf(it.jsonArray) }
  val space = boxOf(question.getValue("space").jsonArray)
  val height = question.getValue("height").jsonPrimitive.double
  val gap = question.getValue("gap").jsonPrimitive.double
  val places = NamePlaces()
  return buildJsonArray {
    for (stepElement in question.getValue("steps").jsonArray) {
      val rawStep = stepElement.jsonArray
      val points = rawStep.mapIndexedNotNull { id, entry ->
        if (entry is JsonNull) null else {
          val coords = entry.jsonArray
          NamePlaces.Point(id, coords[0].jsonPrimitive.double, coords[1].jsonPrimitive.double, coords[2].jsonPrimitive.double)
        }
      }
      val placed = places.place(points, height = height, gap = gap, space = space, clear = clear)
      addJsonArray {
        for (id in rawStep.indices) {
          val box = placed[id]
          if (box == null) add(JsonNull) else addJsonArray {
            add(box.x)
            add(box.y)
          }
        }
      }
    }
  }
}
