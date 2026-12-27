package org.omnibrains.chromesthesia

import android.media.MediaPlayer
import android.os.Looper
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.kit.MovieLoop
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowMediaPlayer
import org.robolectric.shadows.util.DataSource

/** The bar under a video: its place, its loop and its own sound. How it sounds is for VideoSoundTest, on a device. */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class MovieTest {
  @get:Rule val screen = createComposeRule()
  private val synth by lazy { silentSynth() }
  private fun movie(read: () -> Unit): Movie {
    ShadowMediaPlayer.addMediaInfo(DataSource.toDataSource("a video"), ShadowMediaPlayer.MediaInfo(10_000, 0))
    val player = MediaPlayer().apply { setDataSource("a video"); prepare() }
    return Movie(player, synth, hasSound = true) { read() }
  }

  @Test fun itsLoopAndItsSound() {
    val movie = movie { Thread.sleep(60_000) } // a sound that takes its time
    synth.movie = movie
    screen.showPage(synth) { MovieBar() }
    fun choose(what: String) { screen.onNodeWithTag("movie-loop").performClick(); screen.waitForIdle(); screen.onNodeWithText(what).performClick(); screen.waitForIdle() }
    fun at(seconds: Float) { movie.go(seconds); shadowOf(Looper.getMainLooper()).idle() }
    assertTrue(movie.isWhole)
    at(3f)
    choose("Start the loop here")
    assertEquals(MovieLoop(3.0, 10.0), movie.loop)
    at(5f)
    choose("End the loop here")
    assertEquals(MovieLoop(3.0, 5.0), movie.loop)
    assertEquals(movie.loop, movie.sound!!.loop)
    screen.picture("android-18-video")
    choose("Loop the whole video")
    assertTrue(movie.isWhole)

    screen.onNodeWithTag("movie-effects").performClick()
    assertTrue(movie.isThroughEffects)
    screen.onNodeWithTag("movie-sound").performClick()
    assertTrue(movie.isMuted)
    movie.end()
    val next = movie { Thread.sleep(60_000) }
    assertTrue("the switches hold for the next video", next.isMuted && next.isThroughEffects)
    next.end()
  }

  @Test fun aSoundThatCantBeReadIsLeftToThePlayer() {
    val movie = movie { error("no such file") }
    synth.movie = movie
    screen.showPage(synth) { MovieBar() }
    Thread.sleep(300)
    shadowOf(Looper.getMainLooper()).idle()
    screen.waitForIdle()
    assertEquals(null, movie.sound)
    screen.onNodeWithTag("movie-effects").assertDoesNotExist()
    screen.onNodeWithTag("movie-sound").performClick()
    assertTrue(movie.isMuted)
    movie.isHeard = true
    movie.isMuted = false
    assertFalse(movie.isMuted)
  }
}
