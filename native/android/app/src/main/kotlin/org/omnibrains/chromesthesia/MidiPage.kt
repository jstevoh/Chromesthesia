package org.omnibrains.chromesthesia

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import org.omnibrains.chromesthesia.kit.MidiTarget
import org.omnibrains.chromesthesia.kit.NOTE_NAMES
import kotlin.math.roundToInt

/** Where the notes go, what a keyboard does, and which knob moves what. The words are MidiControls.swift's. */
@Composable
fun MidiPage() {
  val midi = LocalSynth.current.midi
  val output = midi.output
  val channel = midi.channel
  Section(
    "Notes out",
    footer = when {
      output == null -> "Each scan point plays its note, on a synth or in another app."
      channel == null -> "Sixteen channels, for the first 16 points, with pitch bend (2 semitones) between the notes. Channel 10 is often drums."
      output == MidiPorts.APPS -> "In the other app, choose Chromesthesia as the MIDI input. With the volume at 0, only the other app is heard."
      else -> "Rounded to the nearest note. With the volume at 0, the notes go on."
    },
  ) {
    val outputs = midi.outputs
    val gone = listOfNotNull(output?.takeIf { it !in outputs })
    val all = listOf(null) + outputs + gone
    Choice("Send notes to", all.map { if (it == null) "Nothing" else if (it in gone) "$it (unplugged)" else it }, all.indexOf(output), Modifier.testTag("midi-output")) { midi.output = all[it] }
    if (output != null) Choice("Channel", listOf("One per point") + (1..16).map { "$it" }, channel?.plus(1) ?: 0, Modifier.testTag("midi-channel")) { midi.channel = if (it == 0) null else it - 1 }
    if (midi.canSendClock) Toggle("Send the tempo", midi.sendsClock, Modifier.testTag("midi-clock")) { midi.sendsClock = it }
  }
  val leader = midi.leader
  Section("Tempo", footer = if (leader == null) "Keep time with a synth, a drum machine or another app." else "It leads: its Start and Stop play and stop this app, and its tempo goes before the one set here.") {
    val here = midi.leaders
    val leaders = listOf(null) + here + listOfNotNull(leader?.takeIf { it !in here })
    Choice("Follow", leaders.map { if (it == null) "Nobody" else if (it in here) it else "$it (unplugged)" }, leaders.indexOf(leader), Modifier.testTag("midi-leader")) { midi.leader = leaders[it] }
    if (leader != null) {
      val synth = LocalSynth.current
      var tempo by remember { mutableStateOf(synth.engine.clockTempo) }
      LaunchedEffect(leader) { while (true) { tempo = synth.engine.clockTempo; delay(500) } }
      Row(Modifier.fillMaxWidth().testTag("midi-tempo").semantics(mergeDescendants = true) {}.padding(horizontal = 16.dp, vertical = 12.dp)) {
        Text("Its tempo", Modifier.weight(1f), color = Color.White)
        Text(tempo?.let { "${it.roundToInt()} BPM" } ?: "No clock yet", color = Ink.quiet)
      }
    }
  }
  Section("Keyboard", footer = "One key is the root. Hold a chord for its scale.") {
    Toggle("Keyboard sets the key", midi.setsKey, Modifier.testTag("midi-keys")) { midi.setsKey = it }
    if (midi.setsKey) midi.key?.let { key ->
      Row(Modifier.fillMaxWidth().testTag("midi-key").semantics(mergeDescendants = true) {}.padding(horizontal = 16.dp, vertical = 12.dp)) {
        Text("Key", Modifier.weight(1f), color = Color.White)
        Text(NOTE_NAMES[key.root] + key.scale?.let { " $it" }.orEmpty(), color = Ink.quiet)
      }
    }
  }
  val inputs = midi.inputs
  Section("Knobs", footer = (if (inputs.isEmpty()) "No controller found. Plug one in and it works at once. " else "Listening to ${inputs.joinToString(" and ")}. ") + "To choose a knob for a control, press its button, then move the knob.") {
    for (target in MidiTarget.all) Knob(target)
    Action("Back to the usual knobs", "midi-usual") { midi.useUsualKnobs() }
  }
  DisposableEffect(midi) { onDispose { midi.stopLearning() } }
}

@Composable
private fun Knob(target: MidiTarget) {
  val midi = LocalSynth.current.midi
  val knob = midi.knob(target)
  val isLearning = midi.isLearning(target)
  Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 16.dp, end = 4.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically) {
    Column(Modifier.weight(1f)) {
      Text(target.name, color = Color.White)
      midi.note(target)?.let { (text, isAsking) -> Text(text, color = if (isAsking) ASKS else Ink.quiet, style = MaterialTheme.typography.bodySmall) }
    }
    val says = if (isLearning) "Move it" else knob?.let { "CC $it" }
    Box(
      Modifier.testTag("knob-${target.id}").clickable(role = Role.Button) { midi.learn(target) }.semantics { contentDescription = "Knob for ${target.name}"; stateDescription = says ?: "None" }.heightIn(min = 48.dp),
      contentAlignment = Alignment.Center,
    ) {
      Text(
        says ?: "Learn", Modifier.clearAndSetSemantics {}.background(if (isLearning) ASKS else Color.White.copy(alpha = 0.1f), CircleShape).padding(horizontal = 12.dp, vertical = 6.dp),
        color = if (isLearning) Color.Black else if (knob == null) Color.White else Ink.lilac,
      )
    }
    if (knob != null) SignButton(Signs.close, "Free ${target.name}", Modifier.testTag("free-${target.id}"), tint = Ink.quiet) { midi.free(target) }
  }
}
private val ASKS = Color(1f, 0.70f, 0.35f)
