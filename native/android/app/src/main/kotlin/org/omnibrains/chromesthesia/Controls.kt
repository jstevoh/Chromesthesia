package org.omnibrains.chromesthesia

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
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
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import org.omnibrains.chromesthesia.kit.NOTE_NAMES
import org.omnibrains.chromesthesia.kit.Parameter
import java.util.Locale
import kotlin.math.log2
import kotlin.math.pow
import kotlin.math.roundToInt

/*
 * What every panel is made of, after SoundControls.swift. A control is known by the name of its number in a saved
 * patch, and that is its test tag too ("glide", or "droneVoices.freq.2" for one of many), so a test can find it,
 * move it from end to end and ask the engine: PanelTest.kt.
 */

/** The synth all controls move. */
val LocalSynth = compositionLocalOf<Synth> { error("no synth here") }

/** Controls that belong together, under a title. */
@Composable
fun Section(title: String? = null, footer: String? = null, content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
  title?.let { Text(it, Modifier.padding(start = 16.dp, bottom = 6.dp).semantics { heading() }, color = Ink.quiet, style = MaterialTheme.typography.titleSmall) }
  Column(Modifier.fillMaxWidth().background(Ink.row, RoundedCornerShape(16.dp)).padding(vertical = 4.dp), content = content)
  footer?.let { Text(it, Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp), color = Ink.quiet, style = MaterialTheme.typography.bodySmall) }
}

/** How a number is said beside its slider. */
fun interface Said {
  fun words(value: Double): String

  companion object {
    private fun text(pattern: String, value: Double) = String.format(Locale.ROOT, pattern, value)
    val percent = Said { "${(it * 100).roundToInt()} %" }
    val seconds = Said { if (it < 0.1) "${(it * 1000).roundToInt()} ms" else text("%.2f s", it) }
    val hertz = Said { "${it.roundToInt()} Hz" }
    val times = Said { text("%.2f×", it) }
    val beats = Said { "${it.roundToInt()} BPM" }
    val plain = Said { text("%.1f", it) }
    /** The nearest note, with its octave: 440 Hz is A4, and 60 is C4. */
    fun note(midi: Int) = noteNames[midi.mod(12)] + (midi.floorDiv(12) - 1)
    val note = Said { note(it.roundToInt()) }
    val pitch = Said { text("%.1f Hz, ", it) + note((69 + 12 * log2(it / 440)).roundToInt()) }
    /** The output's filter, as the engine reads it (master.cpp). */
    val cutoff = Said { if (it >= 0.99) "Open" else "${(200 * 100.0.pow(it)).roundToInt()} Hz" }
    /** A number and what it counts: "%.1f semitones". */
    fun of(pattern: String) = Said { text(pattern, it) }
  }
}

/** A slider for anything from 0 to 1, that says `shown`. */
@Composable
fun Dial(name: String, value: Double, shown: String, tag: String, change: (Double) -> Unit) = Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
  Row(Modifier.fillMaxWidth().clearAndSetSemantics {}) { // the slider says it
    Text(name, Modifier.weight(1f), color = Color.White)
    Text(shown, color = Ink.quiet)
  }
  Slider(value.toFloat(), { change(it.toDouble()) }, Modifier.testTag(tag).semantics { contentDescription = name; stateDescription = shown })
}

/** A slider. `nth` and `owner` are for one of many, such as a voice's: "Volume" alone could be any. */
@Composable
fun Dial(
  name: String,
  key: String,
  range: ClosedFloatingPointRange<Double>,
  said: Said,
  nth: Int? = null,
  owner: String = "",
  /** Goes by octaves, not by hertz: as much of the slider for 50 to 100 as for 1000 to 2000. */
  byEar: Boolean = false,
  /** Stops at whole numbers only. */
  isWhole: Boolean = false,
) {
  val synth = LocalSynth.current
  val value = synth[key, nth]
  val shown = said.words(value)
  fun place(v: Double) = (if (byEar) log2(v) else v).toFloat()
  Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
    Row(Modifier.fillMaxWidth().clearAndSetSemantics {}) { // the slider says it
      Text(name, Modifier.weight(1f), color = Color.White)
      Text(shown, color = Ink.quiet)
    }
    Slider(
      // A patch may hold more than the slider's end; the slider shows its end then.
      value = place(value.coerceIn(range)),
      onValueChange = { at ->
        // The ends are the range's own numbers, not what is left of them after a float and a logarithm.
        synth[key, nth] = when {
          at <= place(range.start) -> range.start
          at >= place(range.endInclusive) -> range.endInclusive
          byEar -> 2.0.pow(at.toDouble())
          isWhole -> at.roundToInt().toDouble()
          else -> at.toDouble()
        }
      },
      valueRange = place(range.start)..place(range.endInclusive),
      modifier = Modifier.testTag(tag(key, nth)).semantics { contentDescription = if (owner.isEmpty()) name else "$owner: $name"; stateDescription = shown },
    )
  }
}

fun tag(key: String, nth: Int?) = if (nth == null) key else "$key.$nth"

/** A switch for one of the engine's numbers. */
@Composable
fun Toggle(name: String, key: String, nth: Int? = null) {
  val synth = LocalSynth.current
  Toggle(name, synth.isOn(key, nth), Modifier.testTag(tag(key, nth))) { synth.turn(key, it, nth) }
}

/** A switch for anything. */
@Composable
fun Toggle(name: String, isOn: Boolean, modifier: Modifier = Modifier, turn: (Boolean) -> Unit) =
  Row(modifier.fillMaxWidth().toggleable(isOn, role = Role.Switch, onValueChange = turn).heightIn(min = 56.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(name, Modifier.weight(1f), color = Color.White)
    Switch(isOn, onCheckedChange = null, colors = SwitchDefaults.colors(checkedTrackColor = Ink.play, checkedThumbColor = Color.White))
  }

/** A menu for one of the engine's choices. `words` names them, or their own names do, with a capital. */
@Composable
fun Choice(name: String, key: String, nth: Int? = null, about: String? = null, words: List<String>? = null) {
  val synth = LocalSynth.current
  val names = words ?: Parameter.named(key).choices.map { it.replaceFirstChar(Char::titlecase) }
  Choice(name, names, synth[key, nth].toInt(), Modifier.testTag(tag(key, nth)), about) { synth[key, nth] = it.toDouble() }
}

/** A menu for anything. `about` is a line on what is chosen. At -1 nothing is chosen, and it says `none`. */
@Composable
fun Choice(name: String, names: List<String>, chosen: Int, modifier: Modifier = Modifier, about: String? = null, none: String = "None", choose: (Int) -> Unit) {
  var isOpen by remember { mutableStateOf(false) }
  val shown = names.getOrElse(chosen) { none }
  Box {
    Row(
      modifier.fillMaxWidth().clickable(role = Role.DropdownList) { isOpen = true }.semantics(mergeDescendants = true) { stateDescription = shown }.heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp),
      Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
      Column(Modifier.weight(1f)) {
        Text(name, color = Color.White)
        about?.let { Text(it, color = Ink.quiet, style = MaterialTheme.typography.bodySmall) }
      }
      Text(shown, Modifier.clearAndSetSemantics {}, color = Ink.lilac)
      Icon(Signs.choose, contentDescription = null, Modifier.size(18.dp), tint = Ink.lilac)
    }
    Box(Modifier.align(Alignment.TopEnd)) {
      DropdownMenu(isOpen, onDismissRequest = { isOpen = false }, containerColor = Ink.row) {
        names.forEachIndexed { at, choice ->
          DropdownMenuItem(
            { Text(choice) }, onClick = { isOpen = false; choose(at) },
            trailingIcon = { if (at == chosen) Icon(Signs.chosen, contentDescription = "Chosen", tint = Ink.lilac) },
          )
        }
      }
    }
  }
}

/** A few choices side by side, all in sight. Its parts are found by "$tag.0", "$tag.1" and so on. */
@Composable
fun Segments(name: String, names: List<String>, chosen: Int, tag: String, choose: (Int) -> Unit) =
  Row(Modifier.fillMaxWidth().testTag(tag).semantics { contentDescription = name }.padding(horizontal = 16.dp, vertical = 8.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
    Text(name, Modifier.clearAndSetSemantics {}, color = Color.White)
    SingleChoiceSegmentedButtonRow(Modifier.weight(1f)) {
      names.forEachIndexed { at, it ->
        SegmentedButton(
          at == chosen, { choose(at) }, SegmentedButtonDefaults.itemShape(at, names.size), icon = {},
          colors = SegmentedButtonDefaults.colors(activeContainerColor = Ink.play, activeContentColor = Color.White, inactiveContainerColor = Color.Transparent, inactiveContentColor = Color.White),
          modifier = Modifier.semantics { contentDescription = "$name: $it" },
        ) { Text(it, maxLines = 1) }
      }
    }
  }
@Composable
fun Segments(name: String, key: String, names: List<String>, first: Int = 0) {
  val synth = LocalSynth.current
  Segments(name, names, synth[key].toInt() - first, key) { synth[key] = (it + first).toDouble() }
}

/** Something to press among the controls. */
@Composable
fun Action(name: String, tag: String, isOn: Boolean = true, press: () -> Unit) =
  Row(Modifier.fillMaxWidth().testTag(tag).clickable(isOn, role = Role.Button, onClick = press).heightIn(min = 56.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(name, color = if (isOn) Ink.lilac else Ink.quiet.copy(alpha = 0.6f))
  }

/** The twelve notes, for a menu. */
val noteNames: List<String> = NOTE_NAMES.toList()
