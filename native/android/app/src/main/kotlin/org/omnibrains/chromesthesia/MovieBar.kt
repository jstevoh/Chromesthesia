package org.omnibrains.chromesthesia

import android.media.MediaPlayer
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/** The video that is the picture now, once it can play. It moves while the app plays, and is gone with its player. On the main thread. */
class Movie(private val player: MediaPlayer, private val keptMute: MutableMute) {
  val length = player.duration / 1000f
  val hasSound = player.trackInfo.any { it.trackType == MediaPlayer.TrackInfo.MEDIA_TRACK_TYPE_AUDIO }
  var seconds by mutableFloatStateOf(0f)
    private set
  /** It holds for the next video too. */
  var isMuted: Boolean
    get() = keptMute.isOn
    set(next) { keptMute.isOn = next; hear() }

  /** False for the moment in which it plays only to show its first frame. */
  internal var isHeard = false
    set(next) { field = next; hear() }
  private fun hear() { val level = if (isMuted || !isHeard) 0f else 1f; player.setVolume(level, level) }
  fun go(to: Float) { seconds = to; player.seekTo((to * 1000).toLong(), MediaPlayer.SEEK_CLOSEST) }
  internal fun look() { seconds = player.currentPosition / 1000f }

  class MutableMute { var isOn by mutableStateOf(false) }
}

/** What a video needs at hand, above the bar with Play: its place, and its own sound. Not yet: a loop in it, and the app's effects on its sound. */
@Composable
internal fun MovieBar() {
  val synth = LocalSynth.current
  val movie = synth.movie ?: return
  LaunchedEffect(movie, synth.isPlaying) { while (synth.isPlaying && synth.movie == movie) { movie.look(); delay(100) } }
  Row(
    Modifier.widthIn(max = 560.dp).fillMaxWidth().background(Ink.bar, CircleShape).border(1.dp, Ink.line, CircleShape).padding(start = 16.dp, end = 8.dp),
    Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
  ) {
    fun words(seconds: Float) = seconds.toInt().let { "%d:%02d".format(it / 60, it % 60) }
    Text(words(movie.seconds), Modifier.clearAndSetSemantics {}, color = Color.White, style = MaterialTheme.typography.labelLarge)
    Slider(
      movie.seconds.coerceIn(0f, movie.length), movie::go, valueRange = 0f..movie.length.coerceAtLeast(0.1f),
      modifier = Modifier.weight(1f).testTag("movie-place").semantics { contentDescription = "Place in the video"; stateDescription = "${words(movie.seconds)} of ${words(movie.length)}" },
    )
    if (movie.hasSound) SignButton(if (movie.isMuted) Signs.silent else Signs.heard, if (movie.isMuted) "Turn on the video’s own sound" else "Mute the video’s own sound", Modifier.testTag("movie-sound")) { movie.isMuted = !movie.isMuted }
  }
}
