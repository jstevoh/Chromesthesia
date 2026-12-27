package org.omnibrains.chromesthesia

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.Line.Dial
import org.omnibrains.chromesthesia.Line.Own
import org.omnibrains.chromesthesia.Line.Toggle
import org.omnibrains.chromesthesia.kit.PathMaker
import org.omnibrains.chromesthesia.kit.ScanPath
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** How the points move: PathControls.swift, line for line, and what a person does with it. */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class ScanPageTest {
  @get:Rule val screen = createComposeRule()
  private fun tap(tag: String) { screen.onNodeWithTag(tag).performScrollTo().performClick(); screen.waitForIdle() }
  private val movement = listOf(
    Dial("Speed", "scanSpeed", 0.0..5.0, "0.00×", "5.00×"),
    Dial("Size", "scanScale", 0.1..3.0, "0.10×", "3.00×"),
    Toggle("On the beat", "isSequencerEnabled"),
    Dial("Tempo", "bpm", 40.0..240.0, "40 BPM", "240 BPM"),
  )

  @Test fun everyControlMovesItsOwnNumber() {
    val synth = silentSynth()
    val its = ScanPath.playing(synth.path)?.name ?: "The sound’s own"
    screen.showPage(synth) { ScanPage() }
    val few = listOf(its) + ScanPath.few.map { it.name }.filter { it != its }
    val save = listOfNotNull("path-save".takeIf { ScanPath.playing(synth.path) == null })
    screen.prove(synth, (listOf("path-make", "path-write") + save + few.map { "path-$it" } + "path-all").map(::Own) + movement)
  }

  @Test fun everyPathCanBeTapped() {
    val synth = silentSynth()
    screen.showPage(synth) { ScanPage() }
    tap("path-all")
    screen.onNodeWithText("Show fewer").assertExists()
    for (path in ScanPath.shipped.filter { one -> ScanPath.few.none { it.name == one.name } && one.formulas != synth.path }) {
      tap("path-${path.name}")
      assertEquals(path.name, path.formulas, synth.path)
      assertEquals(path.name, listOf(null, null), synth.formulaTrouble.toList())
    }
    assertTrue(synth.isMoved)
  }

  @Test fun aPathIsMadeSavedPlayedAgainAndDeleted() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithTag("sound").performClick()
    tap("page-Scan")
    screen.picture("android-20-paths")
    tap("path-make")
    assertEquals(PathMaker().formulas, synth.path)
    screen.onNodeWithTag("path-wobble").performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { it(0.5f) }
    screen.onNodeWithTag("path-detail").performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { it(1f) }
    tap("path-backwards")
    val made = PathMaker(detail = 9, wobble = 0.5, backwards = true)
    assertEquals(made, synth.book.maker)
    assertEquals(made.formulas, synth.path)
    screen.take("path-shape", "Star")
    assertEquals(made.copy(shape = PathMaker.Shape.STAR).formulas, synth.path)
    screen.onNodeWithTag("path-make").performScrollTo()
    screen.picture("android-21-path-maker")
    tap("path-save")
    screen.onNodeWithTag("name").performTextInput("My Star")
    screen.onNodeWithTag("name-done").performClick()
    screen.waitForIdle()
    screen.onNodeWithTag("path-My Star").performScrollTo().assertIsSelected()
    tap("path-Sunflower")
    assertEquals(ScanPath.few.first { it.name == "Sunflower" }.formulas, synth.path)
    // As the app finds it when it is opened again, with the maker as it was.
    val again = silentSynth()
    assertEquals(listOf("My Star"), again.book.shelf.paths.map { it.name })
    assertEquals(synth.book.maker, again.book.maker)
    tap("path-My Star")
    assertEquals("My Star", ScanPath.playing(synth.path, synth.book.shelf.paths)?.name)
    tap("path-delete")
    screen.onNodeWithTag("path-My Star").assertDoesNotExist()
    assertTrue(silentSynth().book.shelf.paths.isEmpty())
  }

  @Test fun equationsAreTypedAsPeopleWriteThem() {
    val synth = silentSynth()
    screen.showPage(synth) { ScanPage() }
    tap("path-write")
    val field = screen.onNodeWithTag("formula.X").performScrollTo()
    field.performTextReplacement("w * (0.5 +")
    assertNotNull(synth.formulaTrouble[0])
    assertEquals("w * (0.5 +", synth.formulas[0])
    screen.onNodeWithTag("path-save").assertIsNotEnabled()
    field.performTextReplacement("w/2 + cos(t + i)*w*0.4")
    assertNull(synth.formulaTrouble[0])
    assertEquals("what was typed stays", "w/2 + cos(t + i)*w*0.4", synth.formulas[0])
    assertEquals("w/2 + Math.cos(t + i)*w*0.4", synth.sound.fields["formulaX"]!!.toString().trim('"'))
    field.assertIsDisplayed()
  }

  @Test fun aScoreHasNoPointsToMove() {
    val synth = silentSynth()
    synth["soundMode"] = org.omnibrains.chromesthesia.kit.Parameter.named("soundMode").choices.indexOf("score").toDouble()
    screen.showPage(synth) { ScanPage() }
    screen.prove(synth, emptyList())
  }
}
