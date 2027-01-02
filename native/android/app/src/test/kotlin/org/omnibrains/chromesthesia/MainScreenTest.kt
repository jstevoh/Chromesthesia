package org.omnibrains.chromesthesia

import org.robolectric.Shadows.shadowOf
import android.os.Looper
import android.app.Application
import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.doubleClick
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pinch
import androidx.compose.ui.test.swipe
import androidx.compose.ui.test.swipeDown
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class MainScreenTest {
  @get:Rule val screen = createComposeRule()

  /** Plays, and from then on the test moves the clock: the points ask for one frame after the other. */
  private fun play(synth: Synth, seconds: Double = 2.0): Float {
    screen.mainClock.autoAdvance = false
    screen.onNodeWithTag("play").performClick()
    assertTrue(synth.silent.isOn)
    return synth.silent.play(seconds).also { screen.mainClock.advanceTimeBy(600) }
  }

  @Test fun playsAndStops() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.waitForIdle()
    screen.picture("android-1-opens")
    val loudest = play(synth)
    assertTrue("silence: $loudest", loudest > 0.01f)
    screen.onNodeWithTag("legend").assertExists()
    screen.picture("android-2-plays")
    screen.onNodeWithTag("play").performClick()
    screen.mainClock.advanceTimeBy(600)
    assertFalse(synth.isPlaying)
    screen.onNodeWithTag("legend").assertDoesNotExist()
  }

  @Test fun theControlsRiseOverHalfThePictureAndGoAway() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithTag("sheet").assertDoesNotExist()
    screen.onNodeWithTag("sound").performClick()
    screen.onNodeWithTag("sheet").assertIsDisplayed()
    val whole = screen.onNodeWithTag("stage").fetchSemanticsNode().size.height
    assertEquals(0.5, screen.onNodeWithTag("sheet").fetchSemanticsNode().size.height.toDouble() / whole, 0.02)
    screen.picture("android-3-controls")
    screen.onNodeWithText("Controls").performTouchInput { swipe(center, center - Offset(0f, whole * 0.4f)) }
    assertTrue(screen.onNodeWithTag("sheet").fetchSemanticsNode().size.height > whole * 0.8)
    screen.onNodeWithTag("sheet-close").performClick()
    screen.onNodeWithTag("sheet").assertDoesNotExist()
    // And pulled down, it goes too.
    screen.onNodeWithTag("sound").performClick()
    screen.onNodeWithText("Controls").performTouchInput { swipeDown(center.y, center.y + whole * 0.4f) }
    screen.onNodeWithTag("sheet").assertDoesNotExist()
  }

  @Test fun aFingerMovesTheScanTwoSizeItAndTwoTapsPutItBack() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    val stage = screen.onNodeWithTag("stage")
    val wide = stage.fetchSemanticsNode().size.width
    stage.performTouchInput { swipe(center, center + Offset(width * 0.25f, 0f)) }
    val x = synth["scanCenterX"]
    assertTrue("a quarter of the screen moved it from 0.5 to $x on $wide", x in 0.65..0.76)
    assertEquals(0.5, synth["scanCenterY"], 0.01)
    val size = synth["scanScale"]
    stage.performTouchInput { pinch(center - Offset(100f, 0f), center - Offset(200f, 0f), center + Offset(100f, 0f), center + Offset(200f, 0f)) }
    assertTrue("pinched from $size to ${synth["scanScale"]}", synth["scanScale"] > size * 1.5)
    stage.performTouchInput { doubleClick() }
    assertEquals(0.5, synth["scanCenterX"], 0.0)
    assertEquals(1.0, synth["scanScale"], 0.0)
  }

  @Test fun anotherPictureSoundsDifferent() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithTag("picture").performClick()
    screen.onNodeWithText("Night City").performClick()
    assertEquals("night-city", (synth.scene as Picture.Demo).file)
    play(synth)
    screen.picture("android-4-night-city")
  }

  @Test fun aPhotoIsTurnedAsItWasTakenAndPlayed() {
    // Red above blue, as a file on the phone.
    val file = File(ApplicationProvider.getApplicationContext<Application>().cacheDir, "photo.png")
    Bitmap.createBitmap(60, 40, Bitmap.Config.ARGB_8888).apply { for (y in 0..<40) for (x in 0..<60) setPixel(x, y, if (y < 20) android.graphics.Color.RED else android.graphics.Color.BLUE) }.also { image -> file.outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    val synth = silentSynth()
    synth["soundMode"] = 3.0
    screen.setContent { MainScreen(synth) }
    synth.open(Uri.fromFile(file))
    screen.waitUntil(10_000) { shadowOf(Looper.getMainLooper()).idle(); !synth.isOpening }
    assertEquals(null, synth.trouble)
    screen.waitForIdle()
    assertEquals("Your photo", synth.scene.name)
    // Between the halves, where the small picture blends them, there may be a little of others.
    val main = synth.colors.filter { it.share > 0.3 }
    assertEquals("red and blue: ${synth.colors}", 2, main.size)
    assertTrue("${synth.colors}", main.sumOf { it.share } > 0.9 && main.any { it.red > 0.9 && it.blue < 0.1 } && main.any { it.blue > 0.9 && it.red < 0.1 })
    synth.open(Uri.fromFile(File("/nowhere.png")))
    screen.waitUntil(10_000) { shadowOf(Looper.getMainLooper()).idle(); !synth.isOpening }
    assertEquals("That picture could not be opened.", synth.trouble)
    assertEquals("the one before stays", "Your photo", synth.scene.name)
  }

  @Test @Config(qualifiers = "w1280dp-h800dp-240dpi") fun aTabletHasTheControlsBesideThePicture() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    val stage = screen.onNodeWithTag("stage").fetchSemanticsNode().boundsInRoot
    val page = screen.onNodeWithTag("page").fetchSemanticsNode().boundsInRoot
    assertTrue("the controls lie on the picture", page.left >= stage.right)
    screen.picture("android-5-tablet")
  }

  @Test @Config(qualifiers = "w915dp-h412dp-420dpi") fun aPhoneOnItsSide() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    play(synth)
    screen.onNodeWithTag("legend").assertDoesNotExist()
    screen.onNodeWithTag("legend-open").assertExists()
    screen.picture("android-6-on-its-side")
  }
}
