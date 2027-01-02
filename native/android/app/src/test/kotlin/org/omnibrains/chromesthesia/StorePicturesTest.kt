package org.omnibrains.chromesthesia

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.kit.Drone
import org.omnibrains.chromesthesia.kit.Patch
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The screens for Google Play's pictures, set up as StoreScene.swift sets them up for Apple's and with the same numbers
 * (PLAN 41, 2.51 o). scripts/native/store-pictures.mjs puts them under their captions. 2, the camera, needs a real phone.
 * A picture of an empty or silent screen would go to the store unseen, so each is asked for what it is meant to show.
 */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = StorePicturesTest.PHONE)
class StorePicturesTest {
  @get:Rule val screen = createComposeRule()

  @Test fun onAPhone() = play("phone")
  @Test fun aScoreOnAPhone() = score("phone")
  @Test fun colorsOnAPhone() = color("phone")
  @Test fun patchesOnAPhone() = patches("phone")
  @Test fun pathsOnAPhone() = path("phone")
  @Test fun aDroneOnAPhone() = drone("phone")
  @Test fun recordingOnAPhone() = record("phone")
  @Test @Config(qualifiers = TABLET) fun onATablet() = play("tablet")
  @Test @Config(qualifiers = TABLET) fun aScoreOnATablet() = score("tablet")
  @Test @Config(qualifiers = TABLET) fun colorsOnATablet() = color("tablet")
  @Test @Config(qualifiers = TABLET) fun patchesOnATablet() = patches("tablet")
  @Test @Config(qualifiers = TABLET) fun pathsOnATablet() = path("tablet")
  @Test @Config(qualifiers = TABLET) fun aDroneOnATablet() = drone("tablet")
  @Test @Config(qualifiers = TABLET) fun recordingOnATablet() = record("tablet")

  private fun play(device: String) = scene(device, 1, "Night City", "First Light") { controls(false) }
  private fun score(device: String) = scene(device, 3, "Lake at Dusk", "Night Score", { (it.engine.playhead ?: 0.0) in 0.6..0.7 }) { controls(false) }
  private fun color(device: String) = scene(device, 4, "Rose Window", "Stained Glass Band") { controls(true) }
  private fun patches(device: String) = scene(device, 5, "Meadow", "Crystal Lattice") {
    tap("patch")
    screen.onNodeWithTag("patches").performScrollToNode(hasTestTag("patch-Crystal Lattice"))
  }
  private fun path(device: String) = scene(device, 6, "Aurora", "First Light") { controls(true); tap("page-Scan") }
  private fun drone(device: String) = scene(device, 7, "Lake at Dusk", "First Light") { synth ->
    synth.play(Drone.shipped.first())
    synth["isDroneEnabled"] = 1.0
    controls(true)
    tap("page-Drone")
  }
  private fun record(device: String) = scene(device, 8, "Night City", "First Light") {
    tap("record")
    screen.onNodeWithContentDescription("Make: Video").performClick()
    screen.onNodeWithTag("export-place").performScrollTo()
    screen.onNodeWithTag("export-about").assertExists()
  }

  /** The wide banner over the page: the picture and its points alone. */
  @Test @Config(qualifiers = "w1024dp-h500dp-xhdpi") fun theBanner() {
    val synth = synth("Lake at Dusk", "First Light")
    synth["scanCenterX"] = 0.68 // the words stand on the left
    synth["scanScale"] = 0.62
    screen.mainClock.autoAdvance = false
    screen.setContent { CompositionLocalProvider(LocalSynth provides synth) { Stage() } }
    synth.play()
    best(synth) { true }
    assertEquals(2048 to 1000, screen.picture("Android-banner-1").run { width to height })
  }

  private fun synth(picture: String, patch: String) = silentSynth().apply {
    show(Picture.demos.single { it.name == picture })
    load(Patch.shipped.single { it.name == patch })
  }

  private fun scene(device: String, nth: Int, picture: String, patch: String, stands: (Synth) -> Boolean = { true }, open: (Synth) -> Unit) {
    val synth = synth(picture, patch)
    screen.setContent { MainScreen(synth) }
    open(synth)
    screen.waitForIdle()
    screen.mainClock.autoAdvance = false // playing, the points ask for one frame after the other
    synth.play()
    best(synth, stands)
    screen.onAllNodes(hasContentDescription("Play")).assertCountEquals(0) // it plays, and says so
    if (nth == 4) screen.onAllNodes(hasContentDescription("of the picture", substring = true)).onFirst().assertExists() // its colors are what it is about
    val shown = screen.picture("Android-$device-$nth")
    assertTrue("${shown.width} x ${shown.height} would be drawn larger than it is", shown.width >= if (device == "phone") 1016 else 1944)
  }

  private fun tap(tag: String) { screen.onNodeWithTag(tag).performClick(); screen.waitForIdle() }
  /** A tablet opens with its controls beside the picture, a phone without. */
  private fun controls(on: Boolean) {
    val isOn = screen.onAllNodes(hasTestTag("page")).fetchSemanticsNodes().isNotEmpty()
    if (isOn != on) tap("sound")
  }

  /** Without the button, and with the clock in a test's hands, nobody tells the screen that it plays: the first pictures still offered Play. */
  private fun tell() { Snapshot.sendApplyNotifications(); screen.mainClock.advanceTimeBy(96) }

  /** Stops where the most notes sound: 30 s show how many that can be, and the next such moment is the picture. */
  private fun best(synth: Synth, stands: (Synth) -> Boolean) {
    val notes = { synth.scan().count { it.hertz != null } }
    fun step(): Int { synth.silent.play(0.1); tell(); return if (stands(synth)) notes() else 0 }
    val most = (0..<300).maxOf { step() }
    assertTrue("only $most notes at once", most >= 3)
    assertTrue("$most notes did not sound again within 60 s", (0..<600).any { step() >= most - 1 })
  }

  companion object {
    const val PHONE = "w412dp-h892dp-420dpi"
    const val TABLET = "w1280dp-h800dp-xhdpi"
  }
}
