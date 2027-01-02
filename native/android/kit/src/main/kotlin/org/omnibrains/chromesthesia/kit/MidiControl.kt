package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.pow

/**
 * Something a MIDI knob can move. The list, its names, and its ranges are the web's
 * (src/midi/targets.ts, exported to midi.json by scripts/native/resources.mjs).
 */
data class MidiTarget(
  val id: String,
  val name: String,
  /** The engine's number, and which one of it. */
  internal val key: String,
  val nth: Int,
  internal val min: Double,
  internal val max: Double,
  internal val step: Double,
  /** Whether equal turns multiply it. */
  internal val log: Boolean,
  /** The controller it answers to before anything is learned. */
  internal val usual: Int?,
) {
  val parameter: Parameter get() = Parameter.named(key)

  /** A value as a knob's travel, 0 to 1. */
  internal fun knob(value: Double): Double {
    val travel = if (log) ln(maxOf(min, value) / min) / ln(max / min) else (value - min) / (max - min)
    return travel.coerceIn(0.0, 1.0)
  }

  /** A knob's travel as the value, on its steps or on larger ones. */
  internal fun value(knob: Double, largerStep: Double? = null): Double {
    val by = largerStep ?: step
    val travel = knob.coerceIn(0.0, 1.0)
    val raw = if (log) min * (max / min).pow(travel) else min + (max - min) * travel
    val low = if (min > 0.0 && by > min) by else min
    // Not coerceIn, which throws when a larger step is past the highest value.
    val stepped = maxOf(low, minOf(max, floor(raw / by + 0.5) * by))
    return floor(stepped * 1e6 + 0.5) / 1e6
  }

  companion object {
    /** Those the engine has a number for. */
    val all: List<MidiTarget> by lazy { MidiTable.web.targets.filter { Parameter.find(it.key) != null } }
  }
}

internal class MidiTable(val targets: List<MidiTarget>, val scales: List<Scale>) {
  data class Scale(val name: String, val notes: List<Int>)

  companion object {
    val web: MidiTable by lazy {
      val root = Shared.json("midi").jsonObject
      val targets = root.getValue("targets").jsonArray.map { element ->
        val obj = element.jsonObject
        MidiTarget(
          id = obj.getValue("id").jsonPrimitive.content,
          name = obj.getValue("name").jsonPrimitive.content,
          key = obj.getValue("key").jsonPrimitive.content,
          nth = obj.getValue("nth").jsonPrimitive.int,
          min = obj.getValue("min").jsonPrimitive.double,
          max = obj.getValue("max").jsonPrimitive.double,
          step = obj.getValue("step").jsonPrimitive.double,
          log = obj.getValue("log").jsonPrimitive.boolean,
          usual = obj["usual"]?.jsonPrimitive?.intOrNull,
        )
      }
      val scales = root.getValue("scales").jsonArray.map { element ->
        val obj = element.jsonObject
        Scale(
          name = obj.getValue("name").jsonPrimitive.content,
          notes = obj.getValue("notes").jsonArray.map { it.jsonPrimitive.int },
        )
      }
      MidiTable(targets, scales)
    }
  }
}

/**
 * Which knob moves what, learning a new one, and soft takeover: src/midi/controlIn.ts. A knob
 * does nothing until it reaches the control's present value, so a control never jumps when a
 * patch or a finger has moved it since.
 */
class MidiKnobs(bindings: Map<String, Binding> = usual) {
  /** A controller's number, on one channel (0 to 15) or on any. */
  data class Binding(val cc: Int, val channel: Int? = null)

  private data class Hold(
    /** Where the knob stands, once it has moved. */
    var knob: Double? = null,
    /** The value it last gave the control. While the control still has it, the knob holds it. */
    var gave: Double? = null,
  )

  private val _bindings = bindings.toMutableMap()
  val bindings: Map<String, Binding> get() = _bindings.toMap()

  /** The control that takes the next knob moved. */
  var learning: String? = null
  private val holds = mutableMapOf<String, Hold>()

  private fun holds(id: String, value: Double): Boolean =
    holds[id]?.gave?.let { abs(it - value) < SAME } ?: false

  /** Whether the knob for this control has moved and is still short of its value. */
  fun isWaiting(target: MidiTarget, value: Double): Boolean =
    holds[target.id]?.knob != null && !holds(target.id, value)

  /** One knob, one control: it is taken from whatever had it. Without one the control is freed. */
  fun bind(id: String, binding: Binding?) {
    if (binding != null) {
      _bindings.entries.removeAll { (_, b) ->
        b.cc == binding.cc && (b.channel == null || binding.channel == null || b.channel == binding.channel)
      }
      _bindings[id] = binding
    } else {
      _bindings.remove(id)
    }
    holds.remove(id)
  }

  /**
   * A controller's message. `value` tells where a control stands now, null for one that isn't
   * there, and `set` moves it. `steps` are larger steps for a control.
   */
  fun turn(
    cc: Int,
    channel: Int,
    data: Int,
    among: List<MidiTarget> = MidiTarget.all,
    steps: Map<String, Double> = emptyMap(),
    value: (MidiTarget) -> Double?,
    set: (MidiTarget, Double) -> Unit,
  ) {
    if (cc >= 120) return // channel mode messages, not knobs
    val knob = data / 127.0
    learning?.let { id ->
      bind(id, Binding(cc, channel))
      holds[id] = Hold(knob = knob) // where it stands, to turn from
      learning = null
      return
    }
    for (target in among) {
      val b = _bindings[target.id] ?: continue
      if (b.cc != cc || (b.channel != null && b.channel != channel)) continue
      val hold = holds.getOrPut(target.id) { Hold() }
      val before = hold.knob
      hold.knob = knob
      val now = value(target) ?: continue
      if (!holds(target.id, now)) {
        val at = target.knob(now)
        val passed = before != null && (before - at) * (knob - at) <= 0.0
        if (!passed && abs(knob - at) > REACHED) continue
      }
      val next = target.value(knob, steps[target.id])
      hold.gave = next
      set(target, next)
    }
  }

  companion object {
    private const val REACHED = 3.0 / 127.0 // this close to the control's value, the knob takes hold
    private const val SAME = 1e-6

    val usual: Map<String, Binding> by lazy {
      MidiTable.web.targets.mapNotNull { target -> target.usual?.let { target.id to Binding(it) } }.toMap()
    }
  }
}

/**
 * A keyboard that picks the key: src/midi/keys.ts. One key is the root. Three or more held
 * together are a chord: its lowest key is the root, and the scale is the smallest that has all
 * its notes.
 */
data class MidiKey(
  /** 0 to 11, from C. */
  val root: Int,
  val scale: String?,
  val hertz: Double,
) {
  companion object {
    private const val LOWEST = 28 // E1 to B4: where sixteen voices above the root can be heard
    private const val HIGHEST = 71

    fun from(held: List<Int>, pressed: Int): MidiKey {
      val isChord = held.toSet().size >= 3
      val low = if (isChord) held.minOrNull() ?: pressed else pressed
      val scale = if (isChord) {
        val notes = held.map { (it - low) % 12 }.toSet()
        MidiTable.web.scales
          .filter { it.name != "Chromatic" && notes.all { pc -> pc in it.notes } }
          .minByOrNull { it.notes.size }
          ?.name // the first of the smallest
      } else {
        null
      }
      var note = low
      while (note < LOWEST) note += 12
      while (note > HIGHEST) note -= 12
      return MidiKey(root = low % 12, scale = scale, hertz = 440.0 * 2.0.pow((note - 69) / 12.0))
    }
  }
}

/** Where a control that MIDI moves stands. Null for the slider of an effect that isn't there. */
fun Engine.valueOf(target: MidiTarget): Double? {
  val p = target.parameter
  val effect = p.effect
  if (effect != null && p.slider(target.nth, this[effect].toInt()) == null) return null
  return this[p, target.nth]
}
