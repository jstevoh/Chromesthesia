package org.omnibrains.chromesthesia

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import org.omnibrains.chromesthesia.kit.Parameter
import kotlin.math.roundToInt

/** What each sound mode is called and does, by its name in a saved patch (ModeControls.swift). */
private val modes = mapOf(
  "points" to ("Points" to "Each point plays the color under it."),
  "landscape" to ("Landscape" to "Bright is high ground, dark is low. The loop each point draws over it is the wave you hear."),
  "score" to ("Score" to "A line reads the picture from side to side. Higher is a higher note, and brighter is louder."),
  "colour" to ("Color" to "Each main color of the picture is an instrument, in its own octave. Black is silent."),
)

/** What the points play: the first page of the controls. How they move is on ScanPage. The names are the web app's. */
@Composable
fun SoundPage() {
  val synth = LocalSynth.current
  val mode = synth.mode
  Section(footer = modes[mode]?.second) {
    Choice("Sound mode", "soundMode", words = Parameter.named("soundMode").choices.map { modes[it]?.first ?: it })
  }
  when (mode) { "landscape" -> LandscapeControls(); "score" -> ScoreControls(); "colour" -> ColorControls() }
  // A score has sines of its own, and no points.
  if (mode == "score") return Section("Sound") { Dial("Volume", "volume", 0.0..1.0, Said.percent) }
  Section("Sound") {
    Dial("Volume", "volume", 0.0..1.0, Said.percent)
    Dial("Glide", "glide", 0.005..1.0, Said.seconds)
    Dial("Brightness", "cutoffMod", 0.0..8000.0, Said.hertz)
    Dial("Resonance", "qMod", 0.0..30.0, Said.plain)
    Dial("Light needed for a note", "triggerThreshold", 0.0..1.0, Said.percent)
  }
  Section("Pitch") {
    Dial("Lowest", "baseFreq", 20.0..1000.0, Said.hertz)
    Dial("Range", "freqRange", 0.0..2000.0, Said.hertz)
    Toggle("Keep to a scale", "isScaleLocked")
    Choice("Scale", "scaleName")
    Choice("Root", "rootNoteIndex", words = noteNames)
    Choice("Spacing", "pitchMode")
  }
  Section("Picture to Sound") {
    Trait("Pitch", "frequency")
    Trait("Loudness", "amplitude")
    Trait("Filter", "cutoff")
    Trait("Resonance", "q")
    Trait("Left to right", "pan")
    Trait("Attack", "attack")
    Trait("Decay", "decay")
    Trait("Sustain", "sustain")
    Trait("Release", "release")
  }
  Section("Voices") {
    Points()
    if (mode == "points") Choice("Wave", "voiceWaveShapes")
    Toggle("Play on change", "playOnChange")
    Toggle("Play on motion", "playOnMotion")
    if (synth.isOn("playOnMotion")) {
      Dial("Movement needed", "motionAmount", 0.02..0.5, Said.percent)
      Dial("Bend up and down", "motionBend", 0.0..12.0, Said.of("%.1f semitones"))
      Dial("Lean left and right", "motionPan", 0.0..1.0, Said.percent)
    }
    Dial("Attack", "adsr.attack", 0.0..1.0, Said.seconds)
    Dial("Release", "adsr.release", 0.0..4.0, Said.seconds)
  }
}

/** What in the picture sets one part of the sound, in the web's words and three of the apps' own. */
@Composable
private fun Trait(name: String, part: String) = Choice(name, "voiceMappings.$part", words = Parameter.named("voiceMappings.$part").choices.map { traits[it] ?: it.replaceFirstChar(Char::titlecase) })
private val traits = mapOf("x" to "X position", "y" to "Y position (down)", "height" to "Height (up)", "size" to "Size of the area")

/** How many points there are, a whole number. */
@Composable
private fun Points() {
  val synth = LocalSynth.current
  val limits = Parameter.named("voiceCount")
  val count = synth["voiceCount"].roundToInt()
  Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
    Row(Modifier.fillMaxWidth().clearAndSetSemantics {}) {
      Text("Points", Modifier.weight(1f), color = Color.White)
      Text("$count", color = Ink.quiet)
    }
    Slider(
      count.toFloat(), { synth["voiceCount"] = it.roundToInt().toDouble() }, valueRange = limits.min.toFloat()..limits.max.toFloat(),
      modifier = Modifier.testTag("voiceCount").semantics { contentDescription = "Points"; stateDescription = "$count" },
    )
  }
}
