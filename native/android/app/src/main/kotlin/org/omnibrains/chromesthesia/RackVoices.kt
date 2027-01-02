package org.omnibrains.chromesthesia

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import org.omnibrains.chromesthesia.kit.Parameter

/** The waves that a voice of the drone or of its sequencer can have, by their names in a patch. */
private class Waves(val synth: Synth, val key: String) {
  private val choices = Parameter.named(key).choices
  val rack = choices.filter { it in instruments }
  fun now(voice: Int) = synth.chosen(key, voice)
  /** The wave of one voice, or of all of them. */
  fun set(name: String, voice: Int? = null) { synth[key, voice] = choices.indexOf(name).toDouble() }

  companion object {
    /** The Rack's instruments, and what each one's Timbre dial does (src/components/RackPanel.tsx). */
    val instruments = mapOf("fold" to "Folds", "ladder" to "Resonance", "string" to "Pick", "bell" to "Metal")
    val plain = listOf("sine", "triangle", "square", "sawtooth")
    fun word(name: String) = if (name == "auto") "Noise" else name.replaceFirstChar(Char::titlecase)
  }
}

/** The four waves of the web's menu and the Rack's instruments. A patch may have another, which is then in the menu too. */
@Composable
fun WaveMenu(voices: String, voice: Int, id: String, more: List<String> = emptyList()) {
  val waves = Waves(LocalSynth.current, "$voices.type")
  val now = waves.now(voice)
  val usual = Waves.plain + more
  val names = usual + listOfNotNull(now.takeIf { it !in usual && it !in waves.rack }) + waves.rack
  Choice("Wave", names.map(Waves::word), names.indexOf(now), Modifier.testTag("$id-wave")) { waves.set(names[it], voice) }
}

/** One instrument for all four voices, and the dials of every voice that plays one. */
@Composable
fun RackVoices(voices: String, rack: String, id: String) {
  val waves = Waves(LocalSynth.current, "$voices.type")
  val used = (0..<4).map(waves::now).toSet()
  val played = used.filter { it in Waves.instruments }
  Section("Rack voices") {
    // "sine" is what the Classic voices go back to, and none is chosen for some of each.
    val names = listOf("sine") + waves.rack
    val now = if (played.isEmpty()) "sine" else used.singleOrNull()
    Choice("All four play", names.map { if (it == "sine") "Classic" else Waves.word(it) }, names.indexOf(now), Modifier.testTag("$id-instrument"), none = "Mixed") { waves.set(names[it]) }
    if (played.isEmpty()) return@Section
    Dial(played.singleOrNull()?.let(Waves.instruments::get) ?: "Timbre", "$rack.timbre", 0.0..1.0, Said.percent)
    Dial("Tone", "$rack.tone", 0.0..1.0, Said.percent)
    Dial("Decay", "$rack.decay", 0.0..1.0, Said.percent)
    // The drone holds its notes, so only the sequencer has this.
    if (rack == "seqRack") Dial("Hold", "seqRack.hold", 0.0..1.0, Said.percent)
    Dial("Body", "$rack.body", 0.0..1.0, Said.percent)
    Dial("Drift", "$rack.drift", 0.0..1.0, Said.percent)
    Dial("Space", "$rack.space", 0.0..1.0, Said.percent)
    Dial("Size", "$rack.size", 0.0..1.0, Said.percent)
    Dial("Shimmer", "$rack.shimmer", 0.0..1.0, Said.percent)
    Dial("Echo", "$rack.echo", 0.0..1.0, Said.percent)
    Dial("Echo time", "$rack.echoTime", 0.05..1.5, Said.seconds)
    Dial("Repeats", "$rack.echoFeedback", 0.0..0.9, Said.percent)
  }
}
