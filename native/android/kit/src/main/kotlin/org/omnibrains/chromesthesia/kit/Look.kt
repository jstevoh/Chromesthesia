package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.util.Locale
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

/** A colour of the screen, red, green and blue from 0 to 1. */
data class RGB(val red: Double, val green: Double, val blue: Double) {
  /** "#ff9966", as the web's patches write it. */
  val hex: String
    get() = "#" + listOf(red, green, blue).joinToString("") { channel ->
      String.format(Locale.ROOT, "%02x", roundHalfAwayFromZero(clamp01(channel) * 255.0).toInt())
    }

  /** The colour that is farthest from it, which stands out on it. */
  val opposite: RGB get() = RGB(1.0 - red, 1.0 - green, 1.0 - blue)

  companion object {
    val WHITE = RGB(1.0, 1.0, 1.0)
    val BLACK = RGB(0.0, 0.0, 0.0)

    /** Reads "#rrggbb" with ASCII hex digits only, rejecting signs, other scripts' digits, and wrong lengths. */
    fun fromHex(hex: String): RGB? {
      if (hex.length != 7 || hex[0] != '#') return null
      for (i in 1 until 7) {
        val c = hex[i]
        if (c !in '0'..'9' && c !in 'a'..'f' && c !in 'A'..'F') return null
      }
      val all = hex.substring(1).toInt(16)
      return RGB(
        red = ((all shr 16) and 0xFF) / 255.0,
        green = ((all shr 8) and 0xFF) / 255.0,
        blue = (all and 0xFF) / 255.0,
      )
    }
  }
}

/**
 * How the picture is shown, while the points read it as it is (src/lib/backgroundFilters.ts).
 * Its steps are taken in the order they stand here, on the screen and in a film.
 */
data class PictureFilter(
  val id: String,
  val name: String,
  /** Degrees round the colour circle. */
  val hue: Double,
  /** From the middle grey, light from black, saturation from grey: 1 leaves each as it is. */
  val contrast: Double,
  val light: Double,
  val saturation: Double,
  /** What red, green and blue are multiplied by. */
  val tint: List<Double>,
  /** The spread of the bell curve in points of the screen, as in CSS. */
  val blur: Double,
) {
  /** A 3×3 colour matrix and the offset added to each channel after multiplying. */
  data class ColourMatrix(val rows: List<List<Double>>, val add: List<Double>)

  /**
   * All of it but the blur, for one colour: a row of three numbers for each of the red, green and
   * blue to come, and what is then added to each. CSS's own (Filter Effects, 13).
   */
  val colours: ColourMatrix
    get() {
      val c = cos(hue * PI / 180.0)
      val s = sin(hue * PI / 180.0)
      val grey = doubleArrayOf(0.213, 0.715, 0.072)
      val turned = arrayOf(
        doubleArrayOf(0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928),
        doubleArrayOf(0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283),
        doubleArrayOf(0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072),
      )
      val bright = contrast * light
      val more = (0.5 - 0.5 * contrast) * light
      val rows = List(3) { to ->
        List(3) { from ->
          val greyed = (0 until 3).sumOf { grey[it] * turned[it][from] }
          tint[to] * bright * (greyed * (1.0 - saturation) + turned[to][from] * saturation)
        }
      }
      return ColourMatrix(rows = rows, add = tint.map { it * more })
    }

  /** A colour of the picture as it is shown. */
  fun shown(colour: RGB): RGB {
    val (rows, add) = colours
    val from = doubleArrayOf(colour.red, colour.green, colour.blue)
    val to = DoubleArray(3) { row ->
      clamp01((0 until 3).fold(add[row]) { sum, col -> sum + rows[row][col] * from[col] })
    }
    return RGB(to[0], to[1], to[2])
  }

  companion object {
    val all: List<PictureFilter> get() = Look.web.filters

    /** The picture as it is. */
    val plain: PictureFilter get() = all[0]
  }
}

/** The part of a patch that is seen: the points' colours and the picture's filter. */
data class Look(
  /** The colours of the points, one after the other, and of the line through them. One to eight. */
  val palette: List<RGB> = offered.start,
  /** A palette of the list has a name; one that came with a picture or has drifted has none. */
  val paletteName: String = "",
  /** Each point has the opposite of the colour under it instead. */
  val isAuto: Boolean = false,
  val filter: PictureFilter = PictureFilter.plain,
  /** The colours, and now and then the filter, change by themselves while it plays. */
  val drifts: Boolean = false,
  /** How fast, 0 to 1. */
  val drift: Double = 0.3,
) {
  data class Palette(val name: String, val colours: List<RGB>)

  data class Offered(
    val start: List<RGB>,
    val palettes: List<Palette>,
    val pictures: Map<String, List<RGB>>,
  )

  internal data class Web(
    val offered: Offered,
    val filters: List<PictureFilter>,
  )

  fun choose(next: Palette): Look = copy(
    palette = next.colours,
    paletteName = next.name,
    isAuto = false,
  )

  /** The colours that go with one of our pictures or videos. */
  fun suit(colours: List<RGB>): Look = copy(
    palette = colours,
    paletteName = "",
  )

  /** One step of drifting, as on the web (App.tsx, "Visuals Evolution Effect"). */
  fun driftOn(chance: Random): Look {
    val nextPalette: List<RGB>
    val nextPaletteName: String
    if (!isAuto) {
      val far = 5.0 * drift / 255.0
      fun moved(value: Double): Double {
        // Kotlin's nextDouble(from, until) rejects an empty range when drift is 0.
        val step = if (far > 0.0) chance.nextDouble(-far, far) else 0.0
        return clamp01(value + step)
      }
      nextPalette = palette.map { RGB(moved(it.red), moved(it.green), moved(it.blue)) }
      nextPaletteName = ""
    } else {
      nextPalette = palette
      nextPaletteName = paletteName
    }
    val nextFilter = if (chance.nextDouble() < 0.1 * drift && PictureFilter.all.isNotEmpty()) {
      PictureFilter.all.random(chance)
    } else {
      filter
    }
    return copy(palette = nextPalette, paletteName = nextPaletteName, filter = nextFilter)
  }

  /** The same as the web writes it in a patch. */
  val fields: JsonObject get() = buildJsonObject {
    put("visualPalette", buildJsonArray { for (colour in palette) add(colour.hex) })
    put("visualPaletteName", paletteName)
    put("visualColorMode", if (isAuto) "auto" else "preset")
    put("visualBackgroundFilter", filter.id)
    put("isVisualsEvolving", drifts)
    put("visualsEvolutionAmount", drift)
  }

  companion object {
    /** A patch's look, or null when it says nothing valid of one, as the shipped sound patches don't. */
    fun of(fields: JsonObject): Look? {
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

    private val LOOK_KEYS = setOf("visualColorMode", "visualPalette", "visualPaletteName", "visualBackgroundFilter", "isVisualsEvolving", "visualsEvolutionAmount", "isEvolutionLinked")

    const val DRIFT_SECONDS = 3.0

    /** Made from the web's source by scripts/native/resources.mjs. */
    internal val web: Web by lazy {
      val root = Shared.json("look").jsonObject
      fun readColours(list: JsonArray): List<RGB> =
        list.mapNotNull { RGB.fromHex(it.jsonPrimitive.content) }
      fun readNamed(key: String): List<Palette> =
        root.getValue(key).jsonArray.map { entry ->
          val obj = entry.jsonObject
          Palette(
            name = obj.getValue("name").jsonPrimitive.content,
            colours = readColours(obj.getValue("colours").jsonArray),
          )
        }
      val filters = root.getValue("filters").jsonArray.map { entry ->
        val obj = entry.jsonObject
        PictureFilter(
          id = obj.getValue("id").jsonPrimitive.content,
          name = obj.getValue("name").jsonPrimitive.content,
          hue = obj.getValue("hue").jsonPrimitive.double,
          contrast = obj.getValue("contrast").jsonPrimitive.double,
          light = obj.getValue("light").jsonPrimitive.double,
          saturation = obj.getValue("saturation").jsonPrimitive.double,
          tint = obj.getValue("tint").jsonArray.map { it.jsonPrimitive.double },
          blur = obj.getValue("blur").jsonPrimitive.double,
        )
      }
      check(filters.isNotEmpty()) { "the app is missing look.json filters" }
      val demos = linkedMapOf<String, List<RGB>>()
      for (demo in readNamed("demos")) demos[demo.name] = demo.colours
      Web(
        offered = Offered(
          start = readColours(root.getValue("start").jsonArray),
          palettes = readNamed("palettes"),
          pictures = demos,
        ),
        filters = filters,
      )
    }

    val offered: Offered get() = web.offered
  }
}

internal fun clamp01(value: Double): Double = when {
  value <= 0.0 -> 0.0
  value >= 1.0 -> 1.0
  else -> value
}
