package org.omnibrains.chromesthesia

import android.media.MediaExtractor
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import org.omnibrains.chromesthesia.kit.MovieLoop

/** The video that is the picture now, once it can play. It moves while the app plays, and is gone with its player. On the main thread. */
class Movie(
  private val player: MediaPlayer, private val synth: Synth,
  val hasSound: Boolean = player.trackInfo.any { it.trackType == MediaPlayer.TrackInfo.MEDIA_TRACK_TYPE_AUDIO },
  open: (MediaExtractor) -> Unit,
) {
  val length = player.duration / 1000f
  var seconds by mutableFloatStateOf(0f)
    private set
  private val whole = MovieLoop(0.0, length.toDouble())
  /** Its sound on the way through the engine. Null when it has none, or none that can be read this way: then the player plays it. */
  internal var sound by mutableStateOf<VideoSound?>(null)
    private set
  /** The part that goes round. */
  var loop by mutableStateOf(whole)
    private set
  val isWhole get() = loop == whole
  /** On its way to another place. */
  private var isSeeking = false

  /** Both hold for the next video too. */
  var isMuted: Boolean
    get() = synth.videoSwitches.isMuted
    set(next) { synth.videoSwitches.isMuted = next; hear() }
  var isThroughEffects: Boolean
    get() = synth.videoSwitches.isThroughEffects
    set(next) { synth.videoSwitches.isThroughEffects = next; hear() }

  init {
    player.setOnSeekCompleteListener { isSeeking = false }
    player.setOnCompletionListener { goRound(); player.start() } // it goes round by itself only from its very end to its start
    if (hasSound) sound = VideoSound(synth.engine, synth.speakers, loop, open) { main.post { sound?.end(); sound = null; hear() } }
    player.isLooping = true
    hear()
  }

  /** False for the moment in which it plays only to show its first frame. */
  internal var isHeard = false
    set(next) { field = next; if (!next) sound?.clock = null; hear() }
  private fun hear() {
    val level = if (isMuted || !isHeard) 0f else 1f
    if (sound == null) player.setVolume(level, level) else {
      player.setVolume(0f, 0f)
      synth.engine.setInput(level.toDouble(), isThroughEffects)
    }
  }
  fun go(to: Float) {
    seconds = to
    isSeeking = true
    sound?.clock = null
    sound?.jump()
    player.seekTo((to * 1000).toLong(), MediaPlayer.SEEK_CLOSEST)
  }
  internal fun look() { seconds = player.currentPosition / 1000f }

  fun loopStartsHere() { look(); turn(loop.startingAt(seconds.toDouble(), length.toDouble())) }
  fun loopEndsHere() { look(); turn(loop.endingAt(seconds.toDouble(), length.toDouble())) }
  fun loopsAll() = turn(whole)
  internal fun turn(next: MovieLoop) {
    loop = next
    player.isLooping = isWhole
    sound?.loop = next
  }
  private fun goRound() { if (!isSeeking) go(loop.from.toFloat()) }

  /** At each new frame: tells the sound where the picture is, and jumps at the end of its loop. */
  internal fun follow() {
    if (isSeeking) return
    val now = System.nanoTime()
    // To the microsecond, and for the moment in which it is seen. Some players can't say, and then to the millisecond.
    val told = player.timestamp?.takeIf { it.mediaClockRate > 0 }
    val place = if (told != null) told.anchorMediaTimeUs / 1e6 + (now - told.anchorSystemNanoTime) / 1e9 else player.currentPosition / 1e3
    if (isHeard) sound?.clock = VideoSound.Clock(place, now / 1e9)
    if (!isWhole && place >= loop.to) goRound()
  }
  internal fun end() {
    sound?.end()
    sound = null
  }

  /** What is chosen for the sound of every video. */
  class Switches { var isMuted by mutableStateOf(false); var isThroughEffects by mutableStateOf(false) }
  private companion object { val main = Handler(Looper.getMainLooper()) }
}

/** What a video needs at hand, above the bar with Play: its place, the part that goes round, and its own sound. */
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
    Box {
      var isOpen by remember { mutableStateOf(false) }
      SignButton(Signs.round, "Loop, ${words(movie.loop.from.toFloat())} to ${words(movie.loop.to.toFloat())}", Modifier.testTag("movie-loop"), tint = if (movie.isWhole) Color.White else Ink.lilac) { isOpen = true }
      DropdownMenu(isOpen, onDismissRequest = { isOpen = false }, containerColor = Ink.row) {
        DropdownMenuItem({ Text("Start the loop here") }, onClick = { isOpen = false; movie.loopStartsHere() })
        DropdownMenuItem({ Text("End the loop here") }, onClick = { isOpen = false; movie.loopEndsHere() })
        DropdownMenuItem({ Text("Loop the whole video") }, onClick = { isOpen = false; movie.loopsAll() }, enabled = !movie.isWhole)
      }
    }
    if (movie.sound != null) SignButton(Signs.effects, if (movie.isThroughEffects) "Turn off the effects on the video’s own sound" else "Put the effects on the video’s own sound", Modifier.testTag("movie-effects"), tint = if (movie.isThroughEffects) Ink.lilac else Color.White) { movie.isThroughEffects = !movie.isThroughEffects }
    if (movie.hasSound) SignButton(if (movie.isMuted) Signs.silent else Signs.heard, if (movie.isMuted) "Turn on the video’s own sound" else "Mute the video’s own sound", Modifier.testTag("movie-sound")) { movie.isMuted = !movie.isMuted }
  }
}
