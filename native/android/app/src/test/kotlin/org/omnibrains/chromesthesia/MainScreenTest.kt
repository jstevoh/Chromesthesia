package org.omnibrains.chromesthesia

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w412dp-h915dp-420dpi")
class MainScreenTest {
  @get:Rule val screen = createComposeRule()

  @Test fun playsAndStops() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithText("Play").performClick()
    // While it plays the points ask for one frame after the other, so the test moves the clock.
    screen.mainClock.autoAdvance = false
    assertTrue(synth.silent.isOn)
    val loudest = synth.silent.play(2.0)
    assertTrue("silence: $loudest", loudest > 0.01f)
    screen.mainClock.advanceTimeBy(100)
    screen.picture("android-test-playing")
    screen.onNodeWithText("Stop").performClick()
    screen.mainClock.advanceTimeBy(100)
    assertFalse(synth.isPlaying)
    screen.onNodeWithText("Play").assertExists()
  }
}
