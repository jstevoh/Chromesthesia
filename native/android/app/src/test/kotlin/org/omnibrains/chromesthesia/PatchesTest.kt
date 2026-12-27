package org.omnibrains.chromesthesia

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.kit.Drone
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.Parameter
import org.omnibrains.chromesthesia.kit.Patch
import org.omnibrains.chromesthesia.kit.StepSequence
import org.omnibrains.chromesthesia.kit.inOrder
import org.omnibrains.chromesthesia.kit.load
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The sounds the app brings: patches, drones and sequences, chosen on the screens and heard by the engine. */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class PatchesTest {
  @get:Rule val screen = createComposeRule()

  private fun numbers(engine: Engine) = Parameter.all.associate { p -> p.key to List(p.count) { engine[p, it] } }

  @Test fun everyPatchPlaysAsItIs() {
    val synth = silentSynth()
    assertEquals("First Light", synth.patch.name)
    for (patch in Patch.shipped) Engine(48_000.0).use { alone ->
      synth.load(patch)
      assertFalse("${patch.name} says that it was changed", synth.isMoved)
      alone.load(patch)
      // The drone's own settings stay when the scanner gets another patch, so they are asked about elsewhere.
      val ours = numbers(synth.engine).filterKeys { !it.contains("drone", ignoreCase = true) && !it.startsWith("seq") }
      val its = numbers(alone).filterKeys(ours::containsKey)
      assertEquals(patch.name, its, ours)
      assertEquals(patch.name, listOf(null, null), synth.formulaTrouble.toList())
    }
  }

  @Test fun isFoundPlayedAndMarked() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.picture("android-15-sound-bar")
    // In the order of the list, where the ones to start with stand first.
    val at = Patch.inOrder.indexOfFirst { it.name == "First Light" }
    screen.onNodeWithTag("patch-next").performClick()
    assertEquals(Patch.inOrder[at + 1].name, synth.patch.name)
    synth.load(Patch.inOrder[0])
    screen.onNodeWithTag("patch-before").performClick()
    assertEquals(Patch.inOrder.last().name, synth.patch.name)
    synth.load(Patch.shipped[0])
    screen.onNodeWithTag("patch-changed", useUnmergedTree = true).assertDoesNotExist()
    synth["bpm"] = 61.5
    screen.waitForIdle()
    screen.onNodeWithTag("patch-changed", useUnmergedTree = true).assertExists()

    screen.onNodeWithTag("patch").performClick()
    screen.onNodeWithTag("patch-${synth.patch.id}").assertIsDisplayed().assertIsSelected()
    screen.onNodeWithTag("patches").performScrollToNode(hasTestTag("patch-First Light"))
    screen.picture("android-16-sounds")
    val wanted = Patch.shipped.first { it.name == "Deep Sea Echo" }
    screen.onNodeWithTag("patch-search").performTextInput("sea éCHO")
    screen.onNodeWithTag("patch-First Light").assertDoesNotExist()
    screen.onNodeWithTag("patch-${wanted.id}").performClick()
    assertEquals(wanted.name, synth.patch.name)
    screen.onNodeWithTag("patch-search").performTextInput(" xyzzy")
    screen.onNodeWithTag("patches-none").assertIsDisplayed()
    screen.onNodeWithTag("patches-close").performClick()
    screen.onNodeWithTag("patches").assertDoesNotExist()
  }

  @Test fun aDroneAndASequenceAreChosen() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithTag("sound").performClick()
    screen.onNodeWithTag("page-Drone").performScrollTo().performClick()
    val drone = Drone.shipped.first { it.kind == Drone.Kind.PRESET }
    screen.onNodeWithTag("drone-preset").performScrollTo().performClick()
    screen.onNodeWithText(drone.name).performScrollTo().performClick()
    assertEquals(drone, synth.drone)
    assertTrue(synth.isOn("isDroneEnabled") && synth.isMoved)
    screen.onNodeWithTag("page-Steps").performScrollTo().performClick()
    val sequence = StepSequence.shipped[1]
    screen.onNodeWithTag("sequence-preset").performScrollTo().performClick()
    screen.onNodeWithText(sequence.name).performScrollTo().performClick()
    assertEquals(sequence, synth.sequence)
    assertTrue(synth.isOn("isDroneSequencerEnabled"))
    val steps = Parameter.named("droneSequencerVoices.steps")
    val before = List(steps.count) { synth.engine[steps, it] }
    screen.onNodeWithTag("shuffle").performScrollTo().performClick()
    assertTrue(before != List(steps.count) { synth.engine[steps, it] })

    // The next patch is the scanner's alone: the drone keeps its name and settings, and is off.
    synth.step(1)
    assertEquals(drone, synth.drone)
    assertFalse(synth.isOn("isDroneEnabled"))
    // What is sent has all of it: opened elsewhere it is the same sound.
    synth.turnDrone(true)
    synth["masterFilterCutoff"] = 0.4
    val sent = synth.sound.let { Patch("sent", it.name, it.about, it.trim, it.fields) } // what is saved or sent has an id of its own; a shipped one would leave the drone alone
    val other = silentSynth()
    other.load(sent)
    assertTrue("another sound", numbers(synth.engine) == numbers(other.engine))
    assertEquals(sent.fields, other.sound.fields)
  }
}
