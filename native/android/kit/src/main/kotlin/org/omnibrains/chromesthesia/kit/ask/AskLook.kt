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
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.omnibrains.chromesthesia.kit.Look
import org.omnibrains.chromesthesia.kit.NamePlaces
import org.omnibrains.chromesthesia.kit.PatchFormat
import org.omnibrains.chromesthesia.kit.PictureFilter
import org.omnibrains.chromesthesia.kit.PointArt
import org.omnibrains.chromesthesia.kit.PointStyle
import org.omnibrains.chromesthesia.kit.RGB
import org.omnibrains.chromesthesia.kit.ScanPoint
import org.omnibrains.chromesthesia.kit.asJsonBoolean
import org.omnibrains.chromesthesia.kit.asJsonNumber
import org.omnibrains.chromesthesia.kit.asJsonString
import org.omnibrains.chromesthesia.kit.fault

private val LOOK_KEYS = setOf(
  "visualColorMode",
  "visualPalette",
  "visualPaletteName",
  "visualBackgroundFilter",
  "isVisualsEvolving",
  "visualsEvolutionAmount",
  "isEvolutionLinked",
)

/** One question of scripts/android-kit-check.mjs, whose top says how they look. */
internal fun askLook(question: JsonObject): JsonElement = when (question.getValue("ask").jsonPrimitive.content) {
  "read" -> readLook(question.getValue("fields") as JsonObject)?.toFields() ?: JsonNull
  "shown" -> answerShown(question)
  "offered" -> answerOffered()
  "marks" -> answerArt(question, namesOnly = false)
  "names" -> answerArt(question, namesOnly = true)
  else -> fault("no such question")
}

/** A patch's look, or null when it says nothing valid of one, as the shipped sound patches don't. */
internal fun readLook(fields: JsonObject): Look? {
  val said = fields.filter { (key, value) -> key in LOOK_KEYS && PatchFormat.canRead(key, value) }
  if (said.isEmpty()) return null
  val base = Look()
  val palette = (said["visualPalette"] as? JsonArray)?.mapNotNull { it.asJsonString()?.let(RGB::fromHex) } ?: base.palette
  val paletteName = said["visualPaletteName"]?.asJsonString() ?: ""
  val isAuto = said["visualColorMode"]?.asJsonString() == "auto"
  val filterId = said["visualBackgroundFilter"]?.asJsonString()
  val filter = PictureFilter.all.firstOrNull { it.id == filterId } ?: PictureFilter.plain
  val drifts = said["isVisualsEvolving"]?.asJsonBoolean() ?: false
  val drift = said["visualsEvolutionAmount"]?.asJsonNumber()?.coerceIn(0.0, 1.0) ?: base.drift
  return Look(
    palette = palette,
    paletteName = paletteName,
    isAuto = isAuto,
    filter = filter,
    drifts = drifts,
    drift = drift,
  )
}

/** The same as the web writes it. */
internal fun Look.toFields(): JsonObject = buildJsonObject {
  put("visualPalette", buildJsonArray { for (colour in palette) add(colour.hex) })
  put("visualPaletteName", paletteName)
  put("visualColorMode", if (isAuto) "auto" else "preset")
  put("visualBackgroundFilter", filter.id)
  put("isVisualsEvolving", drifts)
  put("visualsEvolutionAmount", drift)
}

private fun answerShown(question: JsonObject): JsonElement {
  val id = question.getValue("filter").jsonPrimitive.content
  val filter = PictureFilter.all.firstOrNull { it.id == id } ?: return fault("no such filter: $id")
  val colour = rgbOf(question.getValue("colour").jsonArray)
  return rgbJson(filter.shown(colour))
}

private fun answerOffered(): JsonElement = buildJsonObject {
  val offered = Look.offered
  put("start", buildJsonArray { for (colour in offered.start) add(colour.hex) })
  put("palettes", buildJsonArray {
    for (palette in offered.palettes) addJsonArray {
      add(palette.name)
      add(buildJsonArray { for (colour in palette.colours) add(colour.hex) })
    }
  })
  put("pictures", buildJsonObject {
    for ((name, colours) in offered.pictures) {
      put(name, buildJsonArray { for (colour in colours) add(colour.hex) })
    }
  })
  put("filters", buildJsonArray {
    for (filter in PictureFilter.all) addJsonArray {
      add(filter.id)
      add(filter.name)
    }
  })
}

private fun answerArt(question: JsonObject, namesOnly: Boolean): JsonElement {
  val styleJson = question.getValue("style") as JsonObject
  val style = PointStyle(
    palette = (styleJson.getValue("palette") as JsonArray).mapNotNull { RGB.fromHex(it.jsonPrimitive.content) },
    isAuto = styleJson.getValue("isAuto").jsonPrimitive.boolean,
    size = styleJson.getValue("size").jsonPrimitive.double,
    points = styleJson.getValue("points").jsonPrimitive.boolean,
    lines = styleJson.getValue("lines").jsonPrimitive.boolean,
    names = styleJson.getValue("names").jsonPrimitive.boolean,
    calm = styleJson.getValue("calm").jsonPrimitive.boolean,
  )
  val space = question.getValue("space").jsonArray
  val width = space[0].jsonPrimitive.double
  val height = space[1].jsonPrimitive.double
  val clear = if (namesOnly) {
    question.getValue("clear").jsonArray.map { boxOf(it.jsonArray) }
  } else {
    emptyList()
  }
  val art = PointArt()
  return buildJsonArray {
    for (stepElement in question.getValue("steps").jsonArray) {
      val step = stepElement as JsonObject
      val points = step.getValue("points").jsonArray.map { pointOf(it as JsonObject) }
      val playhead = step["playhead"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.double
      if (namesOnly) {
        val named = art.names(points, width, height, clear, style, playhead) { it.length * 7.0 }
        addJsonArray {
          for (one in named) addJsonArray {
            add(one.name)
            addJsonArray {
              add(one.box.x)
              add(one.box.y)
              add(one.box.width)
              add(one.box.height)
            }
          }
        }
      } else {
        val time = step.getValue("at").jsonPrimitive.double
        val marks = art.marks(points, width, height, time, style, playhead)
        addJsonArray { for (mark in marks) add(markJson(mark)) }
      }
    }
  }
}

private fun pointOf(obj: JsonObject): ScanPoint {
  val loop = (obj["loop"] as? JsonArray)?.map { item ->
    val xy = item.jsonArray
    PointArt.Point(xy[0].jsonPrimitive.double, xy[1].jsonPrimitive.double)
  }.orEmpty()
  return ScanPoint(
    id = obj.getValue("id").jsonPrimitive.int,
    x = obj.getValue("x").jsonPrimitive.double,
    y = obj.getValue("y").jsonPrimitive.double,
    hertz = obj["hertz"]?.takeIf { it !is JsonNull }?.jsonPrimitive?.double,
    under = obj["under"]?.takeIf { it !is JsonNull }?.let { rgbOf(it.jsonArray) },
    loop = loop,
  )
}

private fun markJson(mark: PointArt.Mark): JsonObject = buildJsonObject {
  put("colour", rgbJson(mark.colour))
  put("alpha", mark.alpha)
  when (val shape = mark.shape) {
    is PointArt.Shape.Line -> {
      put("shape", "line")
      put("at", pointsJson(shape.at))
      put("width", shape.width)
    }
    is PointArt.Shape.Dots -> {
      put("shape", "dots")
      put("at", pointsJson(shape.at))
      put("radius", shape.radius)
    }
    is PointArt.Shape.Ring -> {
      put("shape", "ring")
      put("at", pointsJson(listOf(shape.at)))
      put("radius", shape.radius)
      put("width", shape.width)
    }
    is PointArt.Shape.Glow -> {
      put("shape", "glow")
      put("at", pointsJson(listOf(shape.at)))
      put("radius", shape.radius)
    }
  }
}

private fun rgbOf(array: JsonArray): RGB =
  RGB(array[0].jsonPrimitive.double, array[1].jsonPrimitive.double, array[2].jsonPrimitive.double)

private fun rgbJson(rgb: RGB): JsonArray = buildJsonArray {
  add(rgb.red)
  add(rgb.green)
  add(rgb.blue)
}

private fun pointsJson(points: List<PointArt.Point>): JsonArray = buildJsonArray {
  for (point in points) addJsonArray {
    add(point.x)
    add(point.y)
  }
}

private fun boxOf(array: JsonArray): NamePlaces.Box = NamePlaces.Box(
  x = array[0].jsonPrimitive.double,
  y = array[1].jsonPrimitive.double,
  width = array[2].jsonPrimitive.double,
  height = array[3].jsonPrimitive.double,
)
