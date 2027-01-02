package org.omnibrains.chromesthesia

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/** The first visit, as on the web: the picture under one "Tap to play", then what to try next. It is over once something has been played on this phone and the hints are closed. */
class FirstVisit(context: Context) {
  enum class Stage { START, HINTS, OVER }

  private val kept = context.getSharedPreferences("visit", Context.MODE_PRIVATE)
  var stage by mutableStateOf(if (kept.getBoolean("hasPlayed", false)) Stage.OVER else Stage.START)
    private set

  /** However it was started. */
  fun played() {
    if (stage != Stage.START) return
    kept.edit().putBoolean("hasPlayed", true).apply()
    stage = Stage.HINTS
  }
  fun end() { stage = Stage.OVER }
}

private const val WHAT = "Points of light read this picture. The color under each one is its note."

/** One button over the whole picture, so that a touch anywhere on it starts the sound. */
@Composable
internal fun TapToPlay() {
  val synth = LocalSynth.current
  Column(
    Modifier.fillMaxSize().testTag("tap-to-play").clickable(role = Role.Button, onClick = synth::play).semantics(mergeDescendants = true) {}.padding(24.dp),
    Arrangement.spacedBy(18.dp, Alignment.CenterVertically), Alignment.CenterHorizontally,
  ) {
    Row(
      Modifier.background(Color.White.copy(alpha = 0.3f), CircleShape).padding(10.dp).background(Color.White, CircleShape).heightIn(min = 64.dp).padding(horizontal = 30.dp),
      Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
      Icon(Signs.play, contentDescription = null, Modifier.size(28.dp), tint = Ink.panel)
      Text("Tap to play", color = Ink.panel, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleLarge)
    }
    Text(WHAT, Modifier.widthIn(max = 320.dp).background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(16.dp)).padding(horizontal = 16.dp, vertical = 8.dp), color = Color.White, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium)
  }
}

/** What to try next. Three of the four do it for you. */
@Composable
internal fun FirstHints(modifier: Modifier, choosePhoto: () -> Unit, showPatches: () -> Unit, surprise: () -> Unit, close: () -> Unit) {
  val shape = RoundedCornerShape(20.dp)
  Column(modifier.testTag("hints").widthIn(max = 560.dp).fillMaxWidth().background(Ink.panel.copy(alpha = 0.92f), shape).border(1.dp, Ink.line, shape).padding(12.dp), Arrangement.spacedBy(4.dp)) {
    Row(Modifier.padding(start = 4.dp), verticalAlignment = Alignment.CenterVertically) {
      Text("You are hearing the picture. Next:", Modifier.weight(1f), color = Color.White, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodyMedium)
      SignButton(Signs.close, "Close the hints", Modifier.testTag("hints-close"), press = close)
    }
    Hint("Drag the picture to scan there", Signs.drag)
    fun button(tag: String, press: () -> Unit) = Modifier.clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = 0.1f)).testTag(tag).clickable(role = Role.Button) { close(); press() }
    Hint("Try another sound", Signs.note, button("hint-sound", showPatches))
    Hint("Play your own photo or video", Signs.picture, button("hint-photo", choosePhoto))
    Hint("Get a new picture and sound", Signs.effects, button("hint-surprise", surprise))
  }
}
@Composable
private fun Hint(words: String, sign: ImageVector, modifier: Modifier = Modifier) =
  Row(modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 10.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
    Box(Modifier.size(32.dp).background(Color.White.copy(alpha = 0.15f), CircleShape), contentAlignment = Alignment.Center) { Icon(sign, contentDescription = null, Modifier.size(20.dp), tint = Color.White) }
    Text(words, color = Color.White, style = MaterialTheme.typography.bodyMedium)
  }
