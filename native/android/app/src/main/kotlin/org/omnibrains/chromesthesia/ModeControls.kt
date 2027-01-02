package org.omnibrains.chromesthesia

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import org.omnibrains.chromesthesia.kit.PictureColor
import java.util.Locale
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToInt

/* The controls that a sound mode has of its own, on the page Sound. */

/** How much of its path each point's loop takes in, and how much of the picture's detail is heard. */
@Composable
fun LandscapeControls() = Section("Landscape") {
  Dial("Reach", "landscapeReach", 0.02..1.0, Said.percent)
  Dial("Smooth", "landscapeSmooth", 0.0..1.0, Said.percent)
}

/** The picture is read from side to side, and its rows are the pitches. */
@Composable
fun ScoreControls() {
  val synth = LocalSynth.current
  val onTheBeat = synth.isOn("scoreSynced")
  val bpm = synth["bpm"]
  Section("Score", footer = "Detail leaves out what is evenly bright, such as a clear sky.") {
    Dial("Sweep", "scoreTime", 0.5..60.0, { sweep(it, bpm, onTheBeat) }, byEar = true)
    Toggle("On the beat", "scoreSynced")
    if (onTheBeat) Dial("Tempo", "bpm", 40.0..240.0, Said.beats)
    Choice("Direction", "scoreDirection", words = listOf("Left to right", "Right to left", "There and back"))
    Dial("Detail", "scoreDetail", 0.0..1.0, Said.percent)
    Dial("Light needed for a note", "triggerThreshold", 0.0..1.0, Said.percent)
    Dial("Fade", "scoreFade", 0.01..4.0, Said.seconds, byEar = true)
    Dial("Stereo width", "scoreWidth", 0.0..1.0, Said.percent)
  }
  Section("Pitch") {
    Dial("Lowest", "scoreLow", 30.0..1000.0, Said.pitch, byEar = true)
    Dial("Range", "scoreOctaves", 1.0..8.0, Said.of("%.1f octaves"))
    Segments("Rows", "scoreRows", listOf("64", "128", "256"))
    Toggle("Keep to a scale", "isScaleLocked")
    Choice("Scale", "scaleName")
    Choice("Root", "rootNoteIndex", words = noteNames)
  }
}

/** How long one sweep takes, as the engine plays it (score.cpp): on the beat it is the nearest 1, 2, 4, 8... beats. */
internal fun sweep(seconds: Double, bpm: Double, onTheBeat: Boolean): String {
  if (!onTheBeat || bpm <= 0 || seconds <= 0) return String.format(Locale.ROOT, if (seconds < 10) "%.1f s" else "%.0f s", seconds)
  val beats = 2.0.pow(max(0, log2(seconds * bpm / 60).roundToInt())).toInt()
  return if (beats == 1) "1 beat" else "$beats beats"
}

/** The picture's main colors, what each one plays, and its dials. */
@Composable
fun ColorControls() {
  val synth = LocalSynth.current
  // A video's colors change by themselves, and a still picture reaches the engine a moment after the screen: a tablet, whose
  // controls are open from the start, had an empty list, and the last picture's colors stood there for the next one.
  var looks by remember { mutableIntStateOf(0) }
  LaunchedEffect(synth) { while (true) { delay(500); looks++ } }
  Section("Colors, high to low", footer = "Each color plays its own instrument in its own octave. Where a point stands in the picture picks the note.") {
    looks
    synth.colors.withIndex().reversed().forEach { (place, color) -> Swatch(color, "colourOn", place) }
  }
  Section("Color") {
    Segments("Colors", "colourCount", (2..6).map { "$it" }, first = 2)
    Dial("Octaves between colors", "colourSpread", 0.0..2.0, Said.plain)
    Dial("Picture in the tone", "colourTone", 0.0..1.0, Said.percent)
  }
}

/** One color of the picture. A touch silences it, and another has it heard again. */
@Composable
private fun Swatch(color: PictureColor, key: String, place: Int) {
  val synth = LocalSynth.current
  val isOn = synth.isOn(key, place)
  val share = if (color.share < 0.01) "Under 1 % of the picture" else "${(color.share * 100).roundToInt()} % of the picture"
  Row(
    Modifier.testTag(tag(key, place)).fillMaxWidth().toggleable(isOn, role = Role.Switch) { synth.turn(key, it, place) }
      .semantics { contentDescription = "${color.instrument}, $share" }.heightIn(min = 52.dp).padding(horizontal = 16.dp).alpha(if (isOn) 1f else 0.5f),
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
  ) {
    val shape = RoundedCornerShape(8.dp)
    Box(Modifier.size(44.dp, 32.dp).background(Color(color.red.toFloat(), color.green.toFloat(), color.blue.toFloat()), shape).border(1.dp, Color.White.copy(alpha = 0.25f), shape))
    Column(Modifier.weight(1f)) {
      Text(color.instrument, color = Color.White)
      Text(share, color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
    }
    Icon(if (isOn) Signs.heard else Signs.silent, contentDescription = null, tint = if (isOn) Ink.lilac else Ink.quiet)
  }
}
