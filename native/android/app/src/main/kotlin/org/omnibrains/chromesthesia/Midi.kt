package org.omnibrains.chromesthesia

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import org.omnibrains.chromesthesia.kit.ClockLine
import org.omnibrains.chromesthesia.kit.EffectSlot
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.MidiKey
import org.omnibrains.chromesthesia.kit.MidiKnobs
import org.omnibrains.chromesthesia.kit.MidiTarget
import org.omnibrains.chromesthesia.kit.Parameter
import org.omnibrains.chromesthesia.kit.valueOf

/**
 * The app's MIDI, after Midi.swift: knobs move its controls, a keyboard picks the key, and the points play their notes on a
 * synth. Its settings belong to the phone, not to a patch.
 */
class Midi(context: Context, private val synth: Synth, private val ports: MidiPorts) : AutoCloseable {
  private val kept = context.getSharedPreferences("midi", Context.MODE_PRIVATE)
  private val main = Handler(Looper.getMainLooper())
  private val out = MidiOut(synth.engine, { synth.speakers.start }, ports::send)
  private var knobs = MidiKnobs(kept.getStringSet("knobs", null)?.let(::read) ?: MidiKnobs.usual)
  private val clock = ClockLine(synth.engine) { synth.speakers.start }
  /** `leader`, for the thread that hears it too. */
  @Volatile private var led = kept.getString("leader", null)
  /** The engine's clock goes out. */
  private var clocked = false
  /** Counts changes, so that whatever shows one of them is drawn again. */
  private var changes by mutableIntStateOf(0)

  /** What a keyboard last chose. */
  var key by mutableStateOf<MidiKey?>(null)
    private set
  val inputs get() = run { changes; ports.inputs }
  val outputs get() = run { changes; apps + ports.outputs }
  /** Who can lead: any device that is there, and another app. */
  val leaders get() = run { changes; apps + ports.inputs }
  private val apps = if (ports.reachesApps) listOf(MidiPorts.APPS) else emptyList()

  init {
    ports.onChange = { changes++; play() }
    ports.onMessage = ::hear
    ports.onClock = ::hearClock
    synth.engine.followClock(leader != null)
    ports.open()
    ports.choose(output)
  }

  // Out

  /** The device the notes go to, by its name. */
  var output: String?
    get() = run { changes; kept.getString("output", null) }
    set(next) {
      if (next == output) return
      kept.edit { putString("output", next) }
      out.letGo() // where they sound now
      clocked = false // whoever is new is told where the song is
      ports.choose(next)
      play()
    }
  /** 0 to 15, or null for one for each point. */
  var channel: Int?
    get() = run { changes; kept.getInt("channel", 0).takeIf { it >= 0 } }
    set(next) { kept.edit { putInt("channel", next ?: -1) }; changes++; play() }
  private fun play() {
    val isOn = ports.isSending
    // Said again, it would end the notes that sound.
    val next = if (!isOn) Engine.MidiMode.OFF to 0 else channel?.let { Engine.MidiMode.ONE to it } ?: (Engine.MidiMode.EACH to 0)
    if (next != said) synth.engine.sendMidi(next.first, next.second)
    said = next
    val clocks = isOn && sendsClock && canSendClock
    if (clocks != clocked) synth.engine.sendClock(clocks)
    clocked = clocks
    out.turn(isOn)
  }
  private var said = Engine.MidiMode.OFF to 0
  /** The engine ends its notes at Stop, if it is asked for sound long enough. */
  internal fun rest() = out.letGo()
  override fun close() {
    out.close()
    ports.close()
    main.removeCallbacksAndMessages(null)
  }

  // One tempo with others

  /** Whose clock leads this app, by its name. */
  var leader: String?
    get() = run { changes; led }
    set(next) {
      if (next == led) return
      kept.edit { putString("leader", next) }
      led = next
      clock.forget()
      synth.engine.followClock(next != null)
      changes++
      play()
    }
  var sendsClock: Boolean
    get() = run { changes; kept.getBoolean("clock", false) }
    set(next) { kept.edit { putBoolean("clock", next) }; changes++; play() }
  /** Whoever leads isn't sent a clock back: the two would run after each other. */
  val canSendClock get() = output != null && output != leader

  /** On the thread that hears it. */
  private fun hearClock(m: MidiPorts.Message, at: Long) {
    if (m.from != led) return
    clock.take(m.status, m.a, m.b, at)
    // Start, Continue and Stop are the app's too.
    if (m.status > 0xF8) main.post { if (m.status == 0xFC) { if (synth.isPlaying) synth.stop() } else if (!synth.isPlaying) synth.play() }
  }

  // In

  var setsKey: Boolean
    get() = run { changes; kept.getBoolean("keys", true) }
    set(next) { kept.edit { putBoolean("keys", next) }; down.clear(); changes++ }
  private val down = linkedMapOf<Triple<String, Int, Int>, Int>()

  private fun hear(m: MidiPorts.Message) {
    val channel = m.status and 15
    when (m.status and 0xF0) {
      0xB0 -> {
        val wasLearning = knobs.learning != null
        // Synced to the beat, the scan's speed goes by quarters.
        val steps = if (synth.isOn("isScanSpeedSynced")) mapOf("scanSpeed" to 0.25) else emptyMap()
        knobs.turn(m.a, channel, m.b, steps = steps, value = synth.engine::valueOf) { target, value -> synth[target.parameter.key, target.nth] = value }
        if (wasLearning) keep()
        changes++
      }
      0x90, 0x80 -> {
        // The app's own notes may come back, down a loop. They are not a player's keys.
        if (!setsKey || m.from == output) return
        val id = Triple(m.from, channel, m.a)
        if (m.status and 0xF0 == 0x80 || m.b == 0) { down.remove(id); return }
        down[id] = m.a
        val held = down.values.toList()
        main.removeCallbacks(chord)
        chord = Runnable { choose(MidiKey.from(held, m.a)) }
        main.postDelayed(chord, 30) // until the rest of a chord's keys have landed
      }
    }
  }
  private var chord = Runnable {}
  private fun choose(next: MidiKey) {
    key = next
    synth["rootNoteIndex"] = next.root.toDouble()
    next.scale?.let { Parameter.named("scaleName").choices.indexOf(it) }?.takeIf { it >= 0 }?.let { synth["scaleName"] = it.toDouble() }
    synth["baseFreq"] = next.hertz
    synth.turn("isScaleLocked", true)
  }

  // Knobs

  fun knob(target: MidiTarget): Int? = run { changes; knobs.bindings[target.id]?.cc }
  fun isLearning(target: MidiTarget) = run { changes; knobs.learning == target.id }
  fun learn(target: MidiTarget) { knobs.learning = if (isLearning(target)) null else target.id; changes++ }
  fun stopLearning() { knobs.learning = null; changes++ }
  fun free(target: MidiTarget) { knobs.bind(target.id, null); keep() }
  fun useUsualKnobs() { knobs = MidiKnobs(); keep() }
  private fun keep() { kept.edit { putStringSet("knobs", knobs.bindings.map { (id, its) -> "$id ${its.cc} ${its.channel ?: "any"}" }.toSet()) }; changes++ }
  private fun read(lines: Set<String>) = lines.mapNotNull { line ->
    val (id, cc, channel) = line.split(" ").takeIf { it.size == 3 } ?: return@mapNotNull null
    cc.toIntOrNull()?.let { id to MidiKnobs.Binding(it, channel.toIntOrNull()) }
  }.toMap()

  /** What there is to say of a control, under its name, and whether the person has to do something. */
  fun note(target: MidiTarget): Pair<String, Boolean>? {
    synth[target.parameter.key, target.nth] // read here, so that the screen follows it
    val at = synth.engine.valueOf(target) ?: return "No effect here" to false
    if (knob(target) != null && knobs.isWaiting(target, at)) return "Turn to its value" to true
    val slot = EffectSlot.all.firstOrNull { it.sliders == target.parameter } ?: return null
    return slot.effects[synth[slot.chooser.key].toInt()].sliders[target.nth] to false
  }
}
