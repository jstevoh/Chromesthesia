package org.omnibrains.chromesthesia

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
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
    screen.onNodeWithTag("hints-close").performClick()
    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithTag("hints").assertDoesNotExist()
    assertEquals("not again", FirstVisit.Stage.OVER, silentSynth(isFirstVisit = true).visit.stage)
  }

  @Test fun aboutHasTheVersionAndTheLicenses() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithTag("picture").performClick()
    screen.onNodeWithText("About Chromesthesia").performScrollTo().performClick()
    screen.onNodeWithTag("version").assertTextContains("Version 0.1 (1)")
    screen.onNodeWithTag("notices").performScrollTo().performClick()
    for (words in listOf("DynamicsCompressorKernel", "Copyright The Android Open Source Project", "END OF TERMS AND CONDITIONS")) screen.onNodeWithTag("notices-text").performScrollToNode(hasText(words, substring = true))
    screen.onNodeWithTag("about-back").performClick()
    screen.onNodeWithTag("about-back").performClick()
    screen.onNodeWithTag("version").assertDoesNotExist()
  }
}
