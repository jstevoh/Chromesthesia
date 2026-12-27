package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.Line.Dial
import org.omnibrains.chromesthesia.Line.Own
import org.omnibrains.chromesthesia.kit.Look
import org.omnibrains.chromesthesia.kit.PictureFilter
import org.omnibrains.chromesthesia.kit.RGB
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.abs
import kotlin.random.Random

/** What is seen: LookPage.kt, and what the picture and the points make of it. */
@RunWith(OnThisMachine::class)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class LookPageTest {
  @get:Rule val screen = createComposeRule()
  private val synth by lazy { silentSynth() }
  private fun press(tag: String) { screen.onNodeWithTag(tag).performScrollTo().performClick(); screen.waitForIdle() }

  @Test fun everythingIsThereAndDoesItsOwn() {
    screen.showPage(synth) { LookPage() }
    val palettes = listOf("Picture’s own") + Look.offered.palettes.map { it.name }
    val filters = PictureFilter.all.map { Own("filter-${it.id}") }
    val size = Dial("Size", "scanPointSize", 1.0..30.0, "1.0", "30.0")
    screen.prove(synth, listOf(Own("colors")) + palettes.map { Own("palette-$it") } + filters + listOf(Own("shows-points"), Own("shows-lines"), Own("shows-names"), size, Own("drifts")))
    val first = synth.look
    for (palette in Look.offered.palettes) {
      press("palette-${palette.name}")
      assertEquals(first.choose(palette), synth.look)
      screen.onNodeWithTag("palette-${palette.name}").assertIsSelected()
    }
    press("palette-Picture’s own")
    assertEquals(first, synth.look)
    for (filter in PictureFilter.all) {
      press("filter-${filter.id}")
      assertEquals(first.copy(filter = filter), synth.look)
      screen.onNodeWithTag("filter-${filter.id}").assertIsSelected()
    }
    synth.look = first
    for (tag in listOf("shows-names", "shows-lines", "shows-points", "drifts")) press(tag)
    assertEquals(Synth.Shows(points = false, lines = false, names = false), synth.shows)
    assertEquals("this phone keeps it", synth.shows, silentSynth().shows)
    assertEquals(first.copy(drifts = true), synth.look)
    screen.onNodeWithTag("drift").performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { it(1f) }
    assertEquals(first.copy(drifts = true, drift = 1.0), synth.look)
    screen.onNodeWithContentDescription("Colors: From the picture").performScrollTo().performClick()
    screen.waitForIdle()
    assertTrue(synth.look.isAuto)
    screen.prove(synth, listOf(Own("colors")) + filters + listOf(Own("shows-points"), size, Own("drifts"), Own("drift")))
  }

  @Test fun aPictureBringsItsColors() {
    synth.show(Picture.demos[2])
    assertEquals(Look.offered.pictures["Night City"], synth.look.palette)
    val before = synth.look
    synth.show(Picture.Photo("Your photo", Bitmap.createBitmap(4, 4, Bitmap.Config.ARGB_8888)))
    assertEquals("one without colors of its own leaves them", before, synth.look)
  }

  @Test fun aFilterIsSeenAndNotHeard() {
    screen.setContent { MainScreen(synth) }
    screen.waitForIdle()
    val seen = synth.seen!!.array().copyOf()
    val plain = screen.picture("android-7-clean")
    synth.look = synth.look.copy(filter = PictureFilter.all.first { it.id == "trippy" })
    val trippy = screen.picture("android-8-psychedelic")
    val filter = synth.look.filter
    // Where nothing stands on the picture. The whole screen is dimmed alike while it is quiet, by a quarter.
    val at = plain.width / 2 to plain.height / 3
    fun Bitmap.color() = getPixel(at.first, at.second).let { RGB((it shr 16 and 0xFF) / 255.0 / 0.75, (it shr 8 and 0xFF) / 255.0 / 0.75, (it and 0xFF) / 255.0 / 0.75) }
    val should = filter.shown(plain.color())
    val its = trippy.color()
    assertTrue("$its and not $should", listOf(its.red - should.red, its.green - should.green, its.blue - should.blue).all { abs(it) < 0.03 })
    assertNotEquals(plain.color(), its)
    assertTrue("the points read the picture as it is", seen.contentEquals(synth.seen!!.array()))
  }

  @Test fun thePointsTakeTheLooksColors() {
    screen.setContent { MainScreen(synth) }
    synth.play()
    synth.silent.play(0.5)
    fun Bitmap.count(near: RGB) = (0..<height step 2).sumOf { y -> (0..<width step 2).count { x -> getPixel(x, y).let { abs((it shr 16 and 0xFF) / 255.0 - near.red) + abs((it shr 8 and 0xFF) / 255.0 - near.green) + abs((it and 0xFF) / 255.0 - near.blue) < 0.12 } } }
    val green = RGB(0.0, 1.0, 0.0)
    screen.mainClock.autoAdvance = false
    val before = screen.picture("android-9-points").count(green)
    synth.look = synth.look.copy(palette = listOf(green))
    screen.mainClock.advanceTimeBy(50)
    val after = screen.picture("android-10-green-points").count(green)
    assertTrue("$before green dots before, and $after after", after > before + 100)
    synth.shows = synth.shows.copy(points = false)
    screen.mainClock.advanceTimeBy(50)
    assertTrue("hidden", screen.picture("android-hidden").count(green) <= before)
  }

  @Test fun itDriftsWithTheScale() {
    synth.look = synth.look.copy(drifts = true, drift = 1.0)
    synth["quantizeAmount"] = 0.5
    val before = synth.look
    repeat(20) { synth.driftOn(Random(it)) }
    assertNotEquals(before.palette, synth.look.palette)
    assertTrue("${synth["quantizeAmount"]}", synth["quantizeAmount"] != 0.5 && synth["quantizeAmount"] in 0.0..1.0)
  }
}
