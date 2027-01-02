package org.omnibrains.chromesthesia

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import org.omnibrains.chromesthesia.kit.EffectSlot
import org.omnibrains.chromesthesia.kit.Parameter
import org.omnibrains.chromesthesia.kit.StepSequence

/** The drone sequencer: sixteen steps in four voices, with instruments and effects of their own. */
@Composable
fun StepsPage() {
  val synth = LocalSynth.current
  var voice by rememberSaveable { mutableIntStateOf(0) }
  var step by rememberSaveable { mutableIntStateOf(0) }
  val names = synth.voiceNames
  val place = voice * Parameter.STEPS + step
  val owner = "${names[voice]}, step ${step + 1}"
  Section("Sequencer") {
    Toggle("Sequencer", "isDroneSequencerEnabled")
    Choice("Preset", StepSequence.shipped.map { it.name }, StepSequence.shipped.indexOf(synth.sequence), Modifier.testTag("sequence-preset"), synth.sequence?.about) { synth.play(StepSequence.shipped[it]) }
    Dial("Volume", "droneSequencerOverallVolume", 0.0..1.0, Said.percent)
  }
  Section("Steps") { StepGrid(voice, step) { row, nth -> voice = row; step = nth }
    Action("New random pattern", "shuffle", press = synth::shuffleSteps)
  }
  Section(owner) {
    Toggle("On", synth.isOn("droneSequencerVoices.steps", place), Modifier.testTag("step-on")) { synth.turn("droneSequencerVoices.steps", it, place) }
    Dial("Note", "droneSequencerVoices.pitch", 24.0..96.0, Said.note, place, owner, isWhole = true)
    Dial("Volume", "droneSequencerVoices.volume", 0.0..1.0, Said.percent, place, owner)
    Dial("Chance", "droneSequencerVoices.probability", 0.0..1.0, Said.percent, place, owner)
    Dial("Length", "droneSequencerVoices.duration", 0.0..1.0, Said.percent, place, owner)
    Action("Hear this step", "hear-step", isOn = synth.isPlaying) { synth.engine.playStep(step, voice) }
  }
  Section("Time") {
    val isSynced = synth.isOn("droneSequencerSyncToGlobal")
    Toggle("Keep the scan's tempo", "droneSequencerSyncToGlobal")
    Dial("Tempo", if (isSynced) "bpm" else "droneSequencerBpm", 40.0..240.0, Said.beats)
    Dial("Swing", "droneSequencerSwing", 0.0..0.5, Said.percent)
    Toggle("Keep to the patch's scale", "droneSequencerLinkToMatrix")
  }
  Section(footer = "The steps change by themselves as they play.") {
    Toggle("Generative", "isSequencerGenerative")
    Dial("Evolution", "sequencerMutationRate", 0.0..0.2, Said.percent)
  }
  RackVoices("droneSequencerVoices", rack = "seqRack", id = "sequencer")
  Section("Voices") {
    Choice("Voice", names, voice, Modifier.testTag("sequencer-voice")) { voice = it }
    WaveMenu("droneSequencerVoices", voice, id = "sequencer", more = listOf("auto"))
    Dial("Volume", "droneSequencerMasterVolumes", 0.0..1.0, Said.percent, voice, names[voice])
    Dial("Attack", "droneSequencerVoices.adsr.attack", 0.01..1.0, Said.seconds, voice, names[voice])
    Dial("Decay", "droneSequencerVoices.adsr.decay", 0.01..1.0, Said.seconds, voice, names[voice])
    Dial("Sustain", "droneSequencerVoices.adsr.sustain", 0.0..1.0, Said.percent, voice, names[voice])
    Dial("Release", "droneSequencerVoices.adsr.release", 0.01..2.0, Said.seconds, voice, names[voice])
  }
  EffectSlots(EffectSlot.sequencer)
}

/**
 * Two rows of eight for each voice, as on the web. A touch switches a step on and chooses it, or chooses one that is on;
 * another touch switches that one off.
 */
@Composable
private fun StepGrid(voice: Int, step: Int, choose: (Int, Int) -> Unit) {
  val synth = LocalSynth.current
  var playing by remember { mutableStateOf<Int?>(null) }
  val isRunning = synth.isPlaying && synth.isOn("isDroneSequencerEnabled")
  LaunchedEffect(isRunning) {
    playing = null
    // Asked for, not told: the audio thread waits for nobody.
    while (isRunning) {
      val now = synth.engine.step
      if (now != playing) {
        playing = now
        if (synth.isOn("isSequencerGenerative")) synth.followSteps()
      }
      delay(15)
    }
  }
  Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), Arrangement.spacedBy(12.dp)) {
    synth.voiceNames.forEachIndexed { row, name ->
      Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(name, color = if (row == voice) Ink.lilac else Ink.quiet, style = MaterialTheme.typography.labelMedium)
        for (first in listOf(0, 8)) Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
          for (nth in first..<first + 8) Cell(row, nth, isChosen = row == voice && nth == step, isPlaying = nth == playing, choose)
        }
      }
    }
  }
}

@Composable
private fun RowScope.Cell(row: Int, nth: Int, isChosen: Boolean, isPlaying: Boolean, choose: (Int, Int) -> Unit) {
  val synth = LocalSynth.current
  val key = "droneSequencerVoices.steps"
  val place = row * Parameter.STEPS + nth
  val isOn = synth.isOn(key, place)
  val shape = RoundedCornerShape(7.dp)
  val color = when {
    isOn -> if (isPlaying) Ink.lilac else Ink.play
    isPlaying -> Color.White.copy(alpha = 0.32f)
    else -> Color.White.copy(alpha = if (nth % 4 == 0) 0.15f else 0.08f)
  }
  Box(
    Modifier.weight(1f).height(34.dp).testTag("step.$row.$nth").clip(shape).background(color)
      .border(if (isChosen) 2.dp else 1.dp, Color.White.copy(alpha = if (isChosen) 1f else if (isPlaying) 0.6f else 0.2f), shape)
      .clickable(role = Role.Button) {
        if (isOn && isChosen) return@clickable synth.turn(key, false, place)
        synth.turn(key, true, place)
        choose(row, nth)
        if (synth.isPlaying) synth.engine.playStep(nth, row)
      }
      .semantics { contentDescription = "${synth.voiceNames[row]}, step ${nth + 1}"; stateDescription = if (isOn) "On" else "Off"; selected = isChosen },
  )
}
