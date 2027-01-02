package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.roundToLong

/**
 * Makes a scan path out of a shape and a few sliders, for a person who doesn't write formulas. What comes out is two formulas
 * like any others, so that a patch, a link and the web play it with nothing new to learn. Every shape stays inside the picture
 * whatever the sliders say: the wobble takes its room from the shape. After PathMaker.swift, letter for letter.
 */
data class PathMaker(
  val shape: Shape = Shape.FLOWER,
  /** Parts of the picture's width and height. */
  val width: Double = 0.8,
  val height: Double = 0.9,
  val detail: Int = 5,
  /** 0 keeps all points together, 1 shares them out over the whole path. */
  val spread: Double = 1.0,
  val wobble: Double = 0.0,
  val backwards: Boolean = false,
) {
  /** `counts` is what `detail` counts, and `range` how far it goes: null if the shape has nothing to count. `key` is its name in a file. */
  enum class Shape(val key: String, val words: String, val counts: String? = null, val range: IntRange? = null) {
    CIRCLE("circle", "Circle"), EIGHT("eight", "Figure eight"), FLOWER("flower", "Flower", "Petals", 2..9), STAR("star", "Star", "Tips", 3..11),
    SPIRAL("spiral", "Spiral", "Turns", 1..6), WAVE("wave", "Wave", "Waves", 1..6), ACROSS("across", "Line across"), DOWN("down", "Line down"),
    GRID("grid", "Grid", "Columns", 2..8),
  }

  /** `detail` as far as the shape takes it. */
  val count: Int get() = shape.range?.let { detail.coerceIn(it) } ?: 1

  val formulas: List<String>
    get() {
      val wide = kept(width, 0.1, 1.0)
      val high = kept(height, 0.1, 1.0)
      val loose = kept(wobble, 0.0, 1.0)
      val apart = kept(spread, 0.0, 1.0)
      val way = if (backwards) "-" else ""
      // Round the whole path once, from the first point to the sixteenth, when they are spread out.
      fun round(speed: Double, times: Int = 1) = "(${way}t*${short(speed)} + i/n*${short(apart * times)} * Math.PI*2)"
      // The same for what runs from one end to the other and starts again.
      fun along(speed: Double) = "((t*${short(speed)} + i/n*${short(apart)}) % 1)"
      val row = "((i + 0.5)/n*2 - 1)"
      val line = if (backwards) "(1 - 2*${along(0.25)})" else "(2*${along(0.25)} - 1)"
      val (x, y) = when (shape) {
        Shape.CIRCLE -> round(0.6).let { p -> "Math.cos$p" to "Math.sin$p" }
        Shape.EIGHT -> round(0.6).let { p -> "Math.sin$p" to "Math.sin(2*$p)" }
        Shape.FLOWER -> {
          val p = round(0.4)
          val out = "(0.55 + 0.45*Math.cos($count*$p))"
          "$out*Math.cos$p" to "$out*Math.sin$p"
        }
        Shape.STAR -> {
          // A hypocycloid: two turns against each other. They have to share no divisor, or a star of six tips would be a triangle drawn twice.
          val near = (1..maxOf(1, (count - 1) / 2)).lastOrNull { common(it, count) == 1 } ?: 1
          val far = count - near
          val p = round(0.3)
          val a = short(far.toDouble() / count)
          val b = short(near.toDouble() / count)
          "($a*Math.cos($near*$p) + $b*Math.cos($far*$p))" to "($a*Math.sin($near*$p) - $b*Math.sin($far*$p))"
        }
        Shape.SPIRAL -> {
          val out = if (backwards) "(1 - ${along(0.12)})" else along(0.12)
          val turn = "($out*$count * Math.PI*2)"
          "$out*Math.cos$turn" to "$out*Math.sin$turn"
        }
        Shape.WAVE -> row to "Math.sin${round(1.2, count)}"
        Shape.ACROSS -> line to row
        Shape.DOWN -> row to line
        Shape.GRID -> {
          val rows = (16 + count - 1) / count
          // Each point circles in its own cell, as wide as the points are spread.
          "((Math.floor(i) % $count + 0.5 + ${short(apart * 0.45)}*Math.cos(${way}t + i*0.8))/$count*2 - 1)" to
            "((Math.floor(i/$count) + 0.5 + ${short(apart * 0.9)}*0.5*Math.sin(${way}t + i*0.8))/$rows*2 - 1)"
        }
      }
      fun whole(shape: String, side: String, size: Double, shake: String): String {
        val room = size / 2
        val own = room * (1 - 0.4 * loose)
        val start = "$side/2 + $side*${short(own)}*$shape"
        return if (loose < 0.005) start else "$start + $side*${short(room - own)}*$shake"
      }
      return listOf(whole(x, "w", wide, "Math.sin(t*1.3 + i*1.9)"), whole(y, "h", high, "Math.cos(t*1.1 + i*2.3)"))
    }

  fun data(): ByteArray = json().toString().encodeToByteArray()
  internal fun json() = JsonObject(mapOf(
    "shape" to JsonPrimitive(shape.key), "width" to JsonPrimitive(width), "height" to JsonPrimitive(height), "detail" to JsonPrimitive(detail),
    "spread" to JsonPrimitive(spread), "wobble" to JsonPrimitive(wobble), "backwards" to JsonPrimitive(backwards),
  ))

  companion object {
    fun read(data: ByteArray): PathMaker? = PatchFile.json(data)?.let(::of)
    internal fun of(json: JsonElement): PathMaker? {
      val all = json as? JsonObject ?: return null
      fun number(key: String) = all[key]?.asJsonNumber()
      return PathMaker(
        shape = Shape.entries.firstOrNull { it.key == all["shape"]?.asJsonString() } ?: return null,
        width = number("width") ?: return null, height = number("height") ?: return null, detail = number("detail")?.toInt() ?: return null,
        spread = number("spread") ?: return null, wobble = number("wobble") ?: return null, backwards = all["backwards"]?.asJsonBoolean() ?: return null,
      )
    }

    private fun kept(value: Double, least: Double, most: Double) = if (value.isFinite()) value.coerceIn(least, most) else least
    /** Three decimals at most, with a dot whatever the language of the phone. */
    private fun short(value: Double): String {
      val whole = (value * 1000).roundToLong()
      val part = whole % 1000
      return if (part == 0L) "${whole / 1000}" else "${whole / 1000}.${part.toString().padStart(3, '0').trimEnd('0')}"
    }
    private tailrec fun common(a: Int, b: Int): Int = if (b == 0) a else common(b, a % b)
  }
}
