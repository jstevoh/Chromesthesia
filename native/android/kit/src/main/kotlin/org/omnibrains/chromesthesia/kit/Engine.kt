package org.omnibrains.chromesthesia.kit

import java.nio.ByteBuffer

/** The C interface, one function for one (native/android/jni/chroma_jni.cpp). Only this file calls it. */
internal object Core {
  init { System.loadLibrary("chroma") }

  external fun create(rate: Double): Long
  external fun destroy(engine: Long)
  external fun paramCount(): Int
  external fun paramKey(nth: Int): String
  external fun paramNumbers(nth: Int): DoubleArray
  external fun paramChoice(id: Int, nth: Int): String?
  external fun effectSlider(params: Int, effect: Int, nth: Int, usual: DoubleArray): String?
  external fun set(engine: Long, id: Int, index: Int, value: Double)
  external fun get(engine: Long, id: Int, index: Int): Double
  external fun begin(engine: Long)
  external fun end(engine: Long, fresh: Boolean)
  external fun setFormula(engine: Long, axis: Int, formula: String): String?
  external fun isFormula(formula: String): Boolean
  external fun trace(formula: String, times: DoubleArray, points: Int, width: Double, height: Double): DoubleArray?
  external fun setPicture(engine: Long, rgba: ByteArray, width: Int, height: Int)
  external fun setFrame(engine: Long, rgba: ByteBuffer, width: Int, height: Int, seconds: Double)
  external fun read(engine: Long, points: FloatArray): Int
  external fun loop(engine: Long, point: Int, xy: FloatArray): Int
  external fun playhead(engine: Long): Double
  external fun colors(engine: Long): FloatArray
  external fun instrument(engine: Long, nth: Int): String?
  external fun step(engine: Long): Int
  external fun playStep(engine: Long, voice: Int, step: Int)
  external fun sendMidi(engine: Long, mode: Int, channel: Int)
  external fun takeMidi(engine: Long, at: DoubleArray, bytes: ByteArray): Int
  external fun createInput(engine: Long, rate: Double): Long
  external fun releaseInput(input: Long)
  external fun setInput(engine: Long, input: Long)
  external fun setInputLevel(engine: Long, level: Double, effects: Boolean)
  external fun busDelay(engine: Long): Double
  external fun writeInput(input: Long, left: FloatArray, right: FloatArray, frames: Int, ahead: Double, fresh: Boolean)
  external fun followClock(engine: Long, follows: Boolean)
  external fun hearClock(engine: Long, status: Int, a: Int, b: Int, seconds: Double)
  external fun clockTempo(engine: Long): Double
  external fun sendClock(engine: Long, sends: Boolean)
  external fun peak(engine: Long): Float
  external fun setPlaying(engine: Long, playing: Boolean)
  external fun render(engine: Long, left: FloatArray, right: FloatArray, frames: Int)
}

/** One of the engine's numbers, by its name in a saved patch: ChromaKit's Parameter. */
class Parameter private constructor(
  val id: Int,
  val key: String,
  /** 1, one for each voice, or one for each step of each voice. */
  val count: Int,
  val min: Double,
  val max: Double,
  val usual: Double,
  /** The names of its choices, in the order of their numbers; empty for a plain number or switch. */
  val choices: List<String>,
  /** Whole numbers only: a switch or a choice. */
  val isStepped: Boolean,
) {
  /** Step `s` of voice `v` of the drone sequencer is number `v * STEPS + s`. */
  val hasSteps get() = count > POINTS
  /** How long its list in a saved patch is: a list of steps is inside its voice. */
  val lists get() = if (hasSteps) count / STEPS else count

  /** For the sliders of a slot of effects ("characterParams"): the parameter that chooses the effect. */
  val effect: Parameter? get() = if (key.endsWith("Params")) find(key.removeSuffix("Params") + "Effect") else null

  /** An effect's slider: its name in a saved patch, and where it is when a patch doesn't say. */
  data class Slider(val key: String, val usual: Double)
  /** Null past the effect's last. */
  fun slider(nth: Int, effect: Int): Slider? {
    val usual = DoubleArray(1)
    return Core.effectSlider(id, effect, nth, usual)?.let { Slider(it, usual[0]) }
  }

  override fun toString() = key

  companion object {
    const val POINTS = 32
    const val STEPS = 16

    val all: List<Parameter> by lazy {
      List(Core.paramCount()) { nth ->
        val (id, count, min, max, usual) = Core.paramNumbers(nth)
        val choices = generateSequence(0) { it + 1 }.map { Core.paramChoice(id.toInt(), it) }.takeWhile { it != null }.map { it!! }.toList()
        Parameter(id.toInt(), Core.paramKey(nth), count.toInt(), min, max, usual, choices, Core.paramNumbers(nth)[5] == 1.0)
      }
    }
    private val byKey by lazy { all.associateBy { it.key } }
    fun find(key: String): Parameter? = byKey[key]
    /** Asking for one that isn't there is a mistake in the code. */
    fun named(key: String): Parameter = byKey[key] ?: error("no parameter $key")
  }
}

/** One of the picture's main colors, 0 to 1 each; `share` is how much of the picture it is. */
data class PictureColor(val red: Double, val green: Double, val blue: Double, val share: Double, val instrument: String)

/** The sound engine. `render` belongs to one thread, everything else to one other: chroma_core.h says more. */
class Engine(val sampleRate: Double) : AutoCloseable {
  enum class Axis { X, Y }

  private var core = Core.create(sampleRate)
  /** The engine for other C++ of ours, such as the speakers. It is gone once this is closed. */
  val address: Long get() = open
  private val open: Long get() = core.also { check(it != 0L) { "the engine is closed" } }

  /** Values outside the range go to its nearest end. */
  operator fun set(parameter: Parameter, voice: Int = 0, value: Double) = Core.set(open, parameter.id, voice, value)
  operator fun get(parameter: Parameter, voice: Int = 0): Double = Core.get(open, parameter.id, voice)

  /** Changes made inside are heard together. `fresh` forgets the pitches of the patch before. */
  fun together(fresh: Boolean = false, changes: () -> Unit) {
    Core.begin(open)
    try { changes() } finally { Core.end(open, fresh) }
  }

  /** What is wrong with the formula, or null when it plays; the one before plays on. */
  fun setFormula(axis: Axis, formula: String): String? = Core.setFormula(open, axis.ordinal, formula)

  /** The picture under the points: red, green, blue and alpha, rows from the top. */
  fun setPicture(rgba: ByteArray, width: Int, height: Int) {
    require(width > 0 && height > 0 && rgba.size.toLong() == 4L * width * height) { "$width by $height is not ${rgba.size} bytes" }
    Core.setPicture(open, rgba, width, height)
  }

  /** The next frame of a video or the camera, `seconds` by any clock that runs on: what moves in it can play. `rgba` is a direct buffer. */
  fun setFrame(rgba: ByteBuffer, width: Int, height: Int, seconds: Double) {
    require(rgba.isDirect && width > 0 && height > 0 && rgba.capacity().toLong() >= 4L * width * height) { "$width by $height is not ${rgba.capacity()} direct bytes" }
    Core.setFrame(open, rgba, width, height, seconds)
  }

  /** The points as last scanned, four numbers each: x and y from 0 to 1, hertz (0 while quiet), and 1 if it shows. Returns how many sound. */
  fun read(points: FloatArray): Int {
    require(points.size >= Parameter.POINTS * 4) { "${points.size} is too short" }
    return Core.read(open, points)
  }
  /** In landscape mode, the loop over the picture that is a point's wave: x and y in turn, 0 to 1. Empty in the others. */
  fun loop(point: Int, places: Int = 128): FloatArray = FloatArray(2 * places).let { it.copyOf(2 * Core.loop(open, point, it)) }
  /** In score mode, where the picture is read, 0 to 1 across it; null when it isn't. */
  val playhead: Double? get() = Core.playhead(open).takeIf { it >= 0 }

  /** The picture's main colors, from low to high: as many as `colourCount` asks for, or fewer. */
  fun colors(): List<PictureColor> = Core.colors(open).toList().chunked(4).mapIndexed { nth, (red, green, blue, share) ->
    PictureColor(red / 255.0, green / 255.0, blue / 255.0, share.toDouble(), Core.instrument(open, nth).orEmpty())
  }

  /** The step the drone sequencer played last, 0 to 15, or null before its first. */
  val step: Int? get() = Core.step(open).takeIf { it >= 0 }
  /** Plays one step of one of the sequencer's voices now, on or not, while the engine plays. */
  fun playStep(step: Int, voice: Int) = Core.playStep(open, voice, step)

  /** Every point on one channel, each pitch at its nearest note, or a channel for each point, with pitch bend for what lies between. */
  enum class MidiMode { OFF, ONE, EACH }
  /** A note that a point plays, or its end: `at` is the second of the sound it is heard at. */
  data class MidiMessage(val at: Double, val status: Int, val a: Int, val b: Int)
  /** The points' notes as MIDI, on `channel` 0 to 15. Each call first ends the notes that sound: call it too when they are to go somewhere else. */
  fun sendMidi(mode: MidiMode, channel: Int = 0) = Core.sendMidi(open, mode.ordinal, channel)
  /** The messages that wait, in the order they were made; some are for up to 0.7 s ahead. For one thread, whichever it is. */
  fun takeMidi(): List<MidiMessage> {
    val at = DoubleArray(64)
    val bytes = ByteArray(3 * at.size)
    return buildList { while (true) {
      val count = Core.takeMidi(open, at, bytes)
      if (count == 0) break
      for (nth in 0..<count) { val (status, a, b) = List(3) { bytes[3 * nth + it].toInt() and 0xFF }; add(MidiMessage(at[nth], status, a, b)) }
    } }
  }

  // A sound from outside, such as a video's own

  /** Makes room for one that comes at this many samples a second. */
  fun input(sampleRate: Double) = EngineInput(Core.createInput(open, sampleRate))
  /** The one that plays beside the engine's own sound, or null for none. */
  fun plug(input: EngineInput?) = Core.setInput(open, input?.open ?: 0)
  /** How loud it is, 0 to 1, and whether it goes through the scanner's effects. */
  fun setInput(level: Double, throughEffects: Boolean) = Core.setInputLevel(open, level, throughEffects)

  /** Seconds by which every sound leaves the engine later than it was made, this one too. It never changes. */
  val busDelay: Double get() = Core.busDelay(open)

  // One tempo with others

  /** Another's MIDI clock leads the steps, the synced scan and the synced drone sequencer. Until one is heard, the engine goes by itself. */
  fun followClock(follows: Boolean) = Core.followClock(open, follows)
  /** One of that clock's messages, and the second of the sound it is for. From one thread at a time; ClockLine sees to both. */
  internal fun hearClock(status: Int, a: Int, b: Int, second: Double) = Core.hearClock(open, status, a, b, second)
  internal fun forgetClock() = Core.hearClock(open, 0, 0, 0, 0.0)
  /** The tempo of the clock that is heard, or null before there is one. */
  val clockTempo: Double? get() = Core.clockTempo(open).takeIf { it > 0 }
  /** The engine's own clock goes out with its MIDI messages. Each call begins it again, for somebody else to follow. */
  fun sendClock(sends: Boolean) = Core.sendClock(open, sends)

  /** The loudest sample since the last call, 0 to 1. */
  fun peak(): Float = Core.peak(open)

  fun setPlaying(playing: Boolean) = Core.setPlaying(open, playing)

  fun render(left: FloatArray, right: FloatArray, frames: Int = left.size) {
    require(frames in 0..minOf(left.size, right.size)) { "$frames samples into ${left.size} and ${right.size}" }
    Core.render(open, left, right, frames)
  }

  override fun close() {
    if (core != 0L) Core.destroy(core)
    core = 0
  }

  companion object {
    /** Whether a path can be used, without an engine. */
    fun isFormula(text: String): Boolean = Core.isFormula(text)
  }
}
