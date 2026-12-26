package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.log2
import kotlin.math.pow
import kotlin.math.truncate

private val NOTE_NAMES = listOf("C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B")

/** What the sound means, in a few words and a colour circle, after Legend.swift and src/legend/noteLegend.ts. */
data class Legend(
  val kind: Kind,
  /** What of the picture sets the pitch: "hue", "brightness", "x" and so on. */
  val trait: String,
  val pitch: String,
  val loud: String,
) {
  enum class Kind(val wire: String) {
    /** The colour picks the note. */
    WHEEL("wheel"),
    /** More of the trait is higher. */
    RAMP("ramp"),
    /** Nothing bends the pitch. */
    STILL("still"),
  }

  /** A stretch of the colour circle that plays one note, from C as 0. In turns, and `from` may be below 0. */
  data class Arc(val note: Int, val from: Double, val to: Double) {
    val name: String get() = NOTE_NAMES[note]
  }

  internal data class Web(
    val scales: Map<String, List<Int>>,
    val higher: Map<String, String>,
    val louder: Map<String, String>,
    val wheels: Map<String, String>,
    val still: String,
    val newton: List<Pair<Double, Double>>,
    val scriabin: List<Pair<Double, Double>>,
    val harbissonRed: Double,
  )

  companion object {
    /** Words for the three traits that only the native apps have. */
    private val own = mapOf(
      "edges" to "A sharper edge",
      "texture" to "Rougher",
      "size" to "A larger area",
    )

    /** Loaded from the shared legend.json resource. */
    internal val web: Web by lazy {
      val json = Shared.json("legend").jsonObject
      fun strings(key: String) = json.getValue(key).jsonObject.mapValues { it.value.jsonPrimitive.content }
      fun spots(key: String) = json.getValue(key).jsonArray.map { entry ->
        val pair = entry.jsonArray
        pair[0].jsonPrimitive.double to pair[1].jsonPrimitive.double
      }
      Web(
        scales = json.getValue("scales").jsonObject.mapValues { (_, list) ->
          list.jsonArray.map { it.jsonPrimitive.int }
        },
        higher = strings("higher"),
        louder = strings("louder"),
        wheels = strings("wheels"),
        still = json.getValue("still").jsonPrimitive.content,
        newton = spots("newton"),
        scriabin = spots("scriabin"),
        harbissonRed = json.getValue("harbissonRed").jsonPrimitive.double,
      )
    }

    /** Voices can be mapped one by one: the trait that most of them use speaks. `first` is said before the pitch. */
    operator fun invoke(
      frequency: List<String>,
      amplitude: List<String>,
      enabled: List<Boolean>,
      pitchMode: String,
      semis: Double,
      freqMod: Double,
      freqRange: Double,
      wheel: String,
      first: String = "",
    ): Legend {
      val on = if (enabled.any { it }) enabled else enabled.map { true }
      fun mostUsed(traits: List<String>): String {
        val used = traits.zip(on).mapNotNull { (trait, isOn) -> if (isOn) trait else null }
        var best = used.firstOrNull() ?: "hue"
        var bestCount = used.count { it == best }
        for (trait in used) {
          val count = used.count { it == trait }
          if (count > bestCount) {
            best = trait
            bestCount = count
          }
        }
        return best
      }
      val words = web
      val trait = mostUsed(frequency)
      val loud = says(mostUsed(amplitude), "louder", words.louder)
      val reach = when (pitchMode) {
        "octaves" -> semis
        "linear" -> freqMod
        else -> freqRange
      }
      val (kind, pitch) = when {
        trait == "hue" && pitchMode != "linear" -> Kind.WHEEL to (words.wheels[wheel] ?: "")
        reach == 0.0 -> Kind.STILL to words.still
        else -> Kind.RAMP to (first + says(trait, "higher", words.higher))
      }
      return Legend(kind = kind, trait = trait, pitch = pitch, loud = loud)
    }

    /** In the web's words, or in ours for the traits that only the app has. */
    private fun says(trait: String, more: String, words: Map<String, String>): String =
      words[trait] ?: own[trait]?.let { "$it is $more" } ?: ""

    /** A scale's steps on a root, as notes from C. Null when nothing snaps the pitch. */
    fun scale(name: String?, root: Int): List<Int>? =
      name?.let { web.scales[it] }?.map { ((it + root) % 12 + 12) % 12 }?.sorted()

    /** The notes round the circle. With the even wheel hue 0 is the root and a turn is an octave. */
    fun arcs(wheel: String, scale: List<Int>?, root: Int): List<Arc> {
      if (wheel == "even") {
        val base = if (scale.isNullOrEmpty()) (0 until 12).toList() else scale
        val steps = base.map { ((it - root) % 12 + 12) % 12 }.toSortedSet().toList()
        return steps.mapIndexed { k, step ->
          val before = if (k > 0) steps[k - 1] else steps[steps.lastIndex] - 12
          val after = if (k < steps.lastIndex) steps[k + 1] else steps[0] + 12
          Arc(
            note = ((step + root) % 12 + 12) % 12,
            from = (before + step) / 24.0,
            to = (step + after) / 24.0,
          )
        }
      }
      // Named wheel: sampled all the way round.
      val many = 720
      val notes = IntArray(many) { k ->
        val hertz = 440.0 * 2.0.pow((pitchClass(wheel, (k + 0.5) / many) - 9.0) / 12.0)
        val sounding = if (scale != null) snapped(hertz, scale) else hertz
        val midi = roundHalfAwayFromZero(69.0 + 12.0 * log2(sounding / 440.0)).toInt()
        (midi % 12 + 12) % 12
      }
      val start = notes.indices.firstOrNull { notes[it] != notes[(it + many - 1) % many] }
        ?: return listOf(Arc(note = notes[0], from = 0.0, to = 1.0))
      val result = mutableListOf<Arc>()
      for (k in start until start + many) {
        val note = notes[k % many]
        val from = if (result.lastOrNull()?.note == note) result.removeAt(result.lastIndex).from else k.toDouble() / many
        result.add(Arc(note = note, from = from, to = (k + 1).toDouble() / many))
      }
      return result
    }

    /** What a colour plays on a wheel that gives the notes themselves; parts are microtones. */
    internal fun pitchClass(wheel: String, turn: Double): Double {
      val degrees = turn * 360.0
      if (wheel == "harbisson") return (web.harbissonRed + degrees / 30.0) % 12.0
      fun gap(spot: Pair<Double, Double>): Double = abs((((spot.first - degrees) % 360.0) + 540.0) % 360.0 - 180.0)
      val spots = if (wheel == "newton") web.newton else web.scriabin
      if (spots.isEmpty()) return 0.0
      return spots.reduce { a, b -> if (gap(b) < gap(a)) b else a }.second
    }

    /** The nearest note of a scale, as quantizeFrequency in src/lib/perceptual.ts. */
    private fun snapped(hertz: Double, scale: List<Int>): Double {
      if (!(hertz > 0.0) || scale.isEmpty()) return hertz
      val midi = 69.0 + 12.0 * log2(hertz / 440.0)
      val octave = floor(midi / 12.0)
      val inOctave = midi - octave * 12.0
      var best = scale[0].toDouble()
      var least = Double.POSITIVE_INFINITY
      for (note in scale) {
        for (candidate in intArrayOf(note - 12, note, note + 12)) {
          val distance = abs(inOctave - candidate)
          if (distance < least - 1e-6) {
            best = candidate.toDouble()
            least = distance
          }
        }
      }
      return 440.0 * 2.0.pow((octave * 12.0 + best - 69.0) / 12.0)
    }
  }
}

/** Matches Swift's `rounded()` (half away from zero), unlike Kotlin's `round()` (half to even). */
internal fun roundHalfAwayFromZero(x: Double): Double {
  val truncated = truncate(x)
  val fraction = x - truncated
  return when {
    fraction >= 0.5 -> truncated + 1.0
    fraction <= -0.5 -> truncated - 1.0
    else -> truncated
  }
}

/** The notes round the colour circle, and whether it uses the screen's OKLab circle. */
data class ColourCircle(val arcs: List<Legend.Arc>, val isEven: Boolean)

private fun Engine.chosen(key: String, voice: Int = 0): String {
  val parameter = Parameter.named(key)
  val nth = this[parameter, voice].toInt()
  return parameter.choices.getOrElse(nth) { "" }
}

private fun Engine.isOn(key: String, voice: Int = 0): Boolean = this[Parameter.named(key), voice] >= 0.5

/** What the sound of the picture means now. `isLive`: video or camera, where something can move. */
fun Engine.legend(isLive: Boolean = false): Legend {
  val base = pictureLegend()
  return if (isLive && chosen("soundMode") != "score" && isOn("playOnMotion")) {
    base.copy(loud = "What moves plays, and more of it is louder")
  } else {
    base
  }
}

private fun Engine.pictureLegend(): Legend {
  val mode = chosen("soundMode")
  // A score's rows: high at the top, and louder where it is brighter, whatever the points are set to.
  if (mode == "score") {
    return Legend(
      frequency = listOf("height"),
      amplitude = listOf("brightness"),
      enabled = listOf(true),
      pitchMode = "linear",
      semis = 0.0,
      freqMod = 1.0,
      freqRange = 0.0,
      wheel = "",
    )
  }
  val count = this[Parameter.named("voiceCount")].toInt()
  val voices = 0 until minOf(count, 16) // points past the 16th share the settings of the first 16
  val enabledKey = if (count < 16) "fewVoicesOn" else "enabledVoices"
  // In Color the hue has the instrument, so the height picks the note where the hue did, always within an octave.
  if (mode == "colour") {
    return Legend(
      frequency = voices.map { chosen("voiceMappings.frequency", it) }.map { if (it == "hue") "height" else it },
      amplitude = voices.map { chosen("voiceMappings.amplitude", it) },
      enabled = voices.map { isOn(enabledKey, it) },
      pitchMode = "linear",
      semis = 0.0,
      freqMod = 1.0,
      freqRange = 0.0,
      wheel = "",
      first = "Color picks the instrument. ",
    )
  }
  return Legend(
    frequency = voices.map { chosen("voiceMappings.frequency", it) },
    amplitude = voices.map { chosen("voiceMappings.amplitude", it) },
    enabled = voices.map { isOn(enabledKey, it) },
    pitchMode = chosen("pitchMode"),
    semis = this[Parameter.named("pitchModSemis")],
    freqMod = this[Parameter.named("freqMod")],
    freqRange = this[Parameter.named("freqRange")],
    wheel = chosen("hueWheel"),
  )
}

/** The notes round the colour circle, and whether it is the points' own circle or the screen's colours. */
fun Engine.colourCircle(): ColourCircle {
  val isSnapped = (isOn("isScaleLocked") || isOn("isSequencerEnabled")) && this[Parameter.named("quantizeAmount")] > 0.0
  val root = this[Parameter.named("rootNoteIndex")].toInt()
  val wheel = chosen("hueWheel")
  return ColourCircle(
    arcs = Legend.arcs(wheel = wheel, scale = if (isSnapped) Legend.scale(chosen("scaleName"), root) else null, root = root),
    isEven = wheel == "even" && chosen("colourMode") == "oklab",
  )
}

/**
 * Where the notes' names go: beside their points, none over another, off the picture or on something
 * that must stay clear. A name keeps its side while that fits, so it doesn't hop about, and one
 * with no free side is left out.
 */
class NamePlaces {
  data class Box(val x: Double, val y: Double, val width: Double, val height: Double) {
    val right: Double get() = x + width
    val bottom: Double get() = y + height
    internal fun overlaps(other: Box): Boolean =
      x < other.right && other.x < right && y < other.bottom && other.y < bottom
  }

  data class Point(val id: Int, val x: Double, val y: Double, val width: Double)

  private var sides: Map<Int, Int> = emptyMap() // by point: right, left, above, below

  fun place(points: List<Point>, height: Double, gap: Double, space: Box, clear: List<Box>): Map<Int, Box> {
    val taken = clear.toMutableList()
    val placed = mutableMapOf<Int, Box>()
    val next = mutableMapOf<Int, Int>()
    for (point in points) {
      val candidates = listOf(
        Box(point.x + gap, point.y - height / 2.0, point.width, height),
        Box(point.x - gap - point.width, point.y - height / 2.0, point.width, height),
        Box(point.x - point.width / 2.0, point.y - gap - height, point.width, height),
        Box(point.x - point.width / 2.0, point.y + gap, point.width, height),
      )
      val last = sides[point.id]
      val order = if (last != null) listOf(last) + (0 until 4).filter { it != last } else listOf(0, 1, 2, 3)
      for (side in order) {
        val box = candidates[side]
        if (box.x < space.x || box.y < space.y || box.right > space.right || box.bottom > space.bottom) continue
        if (taken.any { it.overlaps(box) }) continue
        next[point.id] = side
        placed[point.id] = box
        taken.add(box)
        break
      }
    }
    sides = next
    return placed
  }
}
