package org.omnibrains.chromesthesia

import android.os.Looper
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The first visit, and About. */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class VisitTest {
  @get:Rule val screen = createComposeRule()

  @Test fun theFirstTouchPlaysAndTheHintsComeOnce() {
    val synth = silentSynth(isFirstVisit = true)
    screen.setContent { MainScreen(synth) }
    screen.picture("android-01-first-visit")
    screen.mainClock.autoAdvance = false
    screen.onNodeWithTag("tap-to-play").performClick()
    assertTrue(synth.isPlaying)
    synth.silent.play(1.0)
    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithTag("tap-to-play").assertDoesNotExist()
    screen.onNodeWithTag("hints").assertIsDisplayed()
    screen.picture("android-02-hints")
    screen.onNodeWithTag("hint-sound").assertIsDisplayed()
    screen.onNodeWithTag("hints-close").performClick()
    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithTag("hints").assertDoesNotExist()
    assertEquals("not again", FirstVisit.Stage.OVER, silentSynth(isFirstVisit = true).visit.stage)
  }

  /** The last hint plays another sound over a picture that was made just then, the drone off. */
  @Test fun aSurpriseIsANewPictureAndSound() {
    val synth = silentSynth(isFirstVisit = true)
    screen.setContent { MainScreen(synth) }
    screen.mainClock.autoAdvance = false
    screen.onNodeWithTag("tap-to-play").performClick()
    screen.mainClock.advanceTimeBy(600)
    synth.turnDrone(true)
    val before = synth.patch.id
    screen.onNodeWithTag("hint-surprise").performClick()
    screen.waitUntil(20_000) { shadowOf(Looper.getMainLooper()).idle(); !synth.isOpening }
    val made = synth.scene as Picture.Photo
    assertEquals("New Picture", made.name)
    assertEquals(1280, made.image.width)
    assertTrue(before != synth.patch.id)
    assertTrue(synth.isPlaying && !synth.isOn("isDroneEnabled"))
    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithTag("hints").assertDoesNotExist()
    screen.picture("android-19-surprise")
    // The picture alone leaves the sound as it is.
    val sound = synth.patch.id
    synth.surprise(withSound = false)
    screen.waitUntil(20_000) { shadowOf(Looper.getMainLooper()).idle(); !synth.isOpening }
    assertTrue(made !== synth.scene && synth.patch.id == sound)
  }

  @Test fun aboutHasTheVersionAndTheLicenses() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithTag("picture").performClick()
    screen.onNodeWithText("About Chromesthesia").performScrollTo().performClick()
    val its = ApplicationProvider.getApplicationContext<android.app.Application>().run { packageManager.getPackageInfo(packageName, 0) }
    assertTrue("no version", its.longVersionCode > 0 && Regex("""\d+(\.\d+)+""").matches(its.versionName!!))
    screen.onNodeWithTag("version").assertTextContains("Version ${its.versionName} (${its.longVersionCode})")
    screen.onNodeWithTag("notices").performScrollTo().performClick()
    for (words in listOf("DynamicsCompressorKernel", "Copyright The Android Open Source Project", "END OF TERMS AND CONDITIONS")) screen.onNodeWithTag("notices-text").performScrollToNode(hasText(words, substring = true))
    screen.onNodeWithTag("about-back").performClick()
    screen.onNodeWithTag("about-back").performClick()
    screen.onNodeWithTag("version").assertDoesNotExist()
  }

  /** The phone's own way of drawing it: a dark ground, and the disc from pink to cyan on it. */
  @Test fun theAppHasItsIcon() {
    val app = ApplicationProvider.getApplicationContext<android.app.Application>()
    val icon = app.getDrawable(app.applicationInfo.icon) as android.graphics.drawable.AdaptiveIconDrawable
    val shown = android.graphics.Bitmap.createBitmap(432, 432, android.graphics.Bitmap.Config.ARGB_8888)
    val on = android.graphics.Canvas(shown)
    // The whole sheet, of which a phone shows the middle two thirds.
    for (layer in listOf(icon.background, icon.foreground)) { layer.setBounds(0, 0, 432, 432); layer.draw(on) }
    java.io.File(System.getProperty("pictures")!!, "android-00-icon.png").apply { parentFile!!.mkdirs() }.outputStream().use { shown.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
    fun at(x: Int, y: Int) = shown.getPixel(x, y).let { Triple(it shr 16 and 0xFF, it shr 8 and 0xFF, it and 0xFF) }
    val (top, end) = at(165, 165) to at(275, 280)
    assertTrue("$top", top.first > 220 && top.second < 150)
    assertTrue("$end", end.first < 140 && end.third > 220)
    assertTrue("${at(20, 20)}", at(20, 20).first < 20)
    assertTrue("the middle line", at(216, 216).second > 200)
    assertTrue("an icon in one color", icon.monochrome != null)
  }
}
