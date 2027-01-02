package org.omnibrains.chromesthesia

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import org.omnibrains.chromesthesia.kit.EffectSlot

/** The scanner's four effects, in the order the sound passes them, and then what all of the sound passes on its way out. */
@Composable
fun EffectsPage() {
  EffectSlots(EffectSlot.all)
  Section("Output") {
    Dial("Reverb", "masterReverbSend", 0.0..1.0, Said.percent)
    Dial("Glue compression", "masterCompression", 0.0..1.0, Said.percent)
    Dial("Saturation", "masterSaturation", 0.0..1.0, Said.percent)
    Dial("Filter cutoff", "masterFilterCutoff", 0.0..1.0, Said.cutoff)
  }
}

/** A menu for each slot, and under it the sliders of the effect that is in it. */
@Composable
fun EffectSlots(slots: List<EffectSlot>) {
  val synth = LocalSynth.current
  for (slot in slots) {
    val now = synth[slot.chooser.key].toInt()
    val effect = slot.effects[now]
    Section {
      Choice(slot.name, slot.effects.map { it.name }, now, Modifier.testTag(slot.chooser.key), about = effect.about.takeIf { now > 0 }) { synth.choose(it, slot) }
      effect.sliders.forEachIndexed { nth, name -> Dial(name, slot.sliders.key, 0.0..1.0, Said.percent, nth, owner = slot.name) }
    }
  }
}
