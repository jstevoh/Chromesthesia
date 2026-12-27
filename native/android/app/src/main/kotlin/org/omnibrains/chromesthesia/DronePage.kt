package org.omnibrains.chromesthesia

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import org.omnibrains.chromesthesia.kit.Drone
import org.omnibrains.chromesthesia.kit.EffectSlot
import kotlin.math.min
import kotlin.math.roundToInt

/** The drone: four voices that hold their notes under the scanner's, with an LFO and effects of their own. */
@Composable
fun DronePage() {
  val synth = LocalSynth.current
  var voice by rememberSaveable { mutableIntStateOf(0) }
  Section("Drone") {
    Toggle("Drone", synth.isOn("isDroneEnabled"), Modifier.testTag("isDroneEnabled")) { synth.turnDrone(it) }
    val presets = Drone.shipped.filter { it.kind == Drone.Kind.PRESET }
    // One menu for both kinds, as on the iPhone; a scene brings its volume, bass, room and sequence too.
    val all = presets + Drone.shipped.filter { it.kind == Drone.Kind.SCENE }
    Choice("Preset", all.map { if (it.kind == Drone.Kind.SCENE) "Scene: ${it.name}" else it.name }, all.indexOf(synth.drone), Modifier.testTag("drone-preset"), synth.drone?.about) { synth.play(all[it]) }
    Dial("Volume", "droneMasterVolume", 0.0..1.0, Said.percent)
  }
  Section("Tone") {
    Dial("Cutoff", "droneFilterCutoff", 20.0..10_000.0, Said.hertz, byEar = true)
    Dial("Resonance", "droneFilterResonance", 0.1..20.0, Said.plain)
    Dial("Voice spread", "droneSpread", 0.0..1.0, Said.percent)
    Dial("Saturation", "droneSaturation", 0.0..1.0, Said.percent)
    Dial("Reverb", "droneReverbSend", 0.0..1.0, Said.percent)
    Dial("Sub-harmonic", "droneSubAmount", 0.0..1.0, Said.percent)
  }
  Section("LFO") {
    Choice("Moves", "droneLfoTarget")
    Dial("Speed", "droneLfoFreq", 0.1..20.0, Said.of("%.1f Hz"))
    Depth()
  }
  RackVoices("droneVoices", rack = "droneRack", id = "drone")
  Section("Voices") {
    Segments("Voice", (1..4).map { "$it" }, voice, "drone-voice") { voice = it }
    WaveMenu("droneVoices", voice, id = "drone")
    val owner = "Voice ${voice + 1}"
    Dial("Frequency", "droneVoices.freq", 20.0..2000.0, Said.pitch, voice, owner, byEar = true)
    Dial("Detune", "droneVoices.detune", -50.0..50.0, { "${it.roundToInt()} ct" }, voice, owner)
    Dial("Volume", "droneVoices.volume", 0.0..1.0, Said.percent, voice, owner)
    Dial("Attack", "droneVoices.adsr.attack", 0.01..10.0, Said.seconds, voice, owner)
    Dial("Decay", "droneVoices.adsr.decay", 0.01..10.0, Said.seconds, voice, owner)
    Dial("Sustain", "droneVoices.adsr.sustain", 0.0..1.0, Said.percent, voice, owner)
    Dial("Release", "droneVoices.adsr.release", 0.01..10.0, Said.seconds, voice, owner)
  }
  EffectSlots(EffectSlot.drone)
}

/** In the units of what it moves, in the order of the engine's targets. The engine goes no further than the slider's end, so no more is said. */
@Composable
private fun Depth() {
  val synth = LocalSynth.current
  val (end, said) = when (synth["droneLfoTarget"].toInt()) {
    0 -> 2000.0 to Said { "±${min(2000.0, it).roundToInt()} Hz" }
    1 -> 1.0 to Said { "±${(min(1.0, it) * 100).roundToInt()} %" }
    2 -> 1.0 to Said { "${(min(1.0, it) * 100).roundToInt()} %" }
    3 -> 100.0 to Said { "±${min(100.0, it).roundToInt()} ct" }
    else -> 10.0 to Said { Said.of("±%.1f Q").words(min(10.0, it)) }
  }
  Dial("Depth", "droneLfoAmount", 0.0..end, said)
}
