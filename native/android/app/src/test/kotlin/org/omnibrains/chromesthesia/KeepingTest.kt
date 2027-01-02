package org.omnibrains.chromesthesia

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.Parameter
import org.omnibrains.chromesthesia.kit.Patch
import org.omnibrains.chromesthesia.kit.PatchFile
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.xmlpull.v1.XmlPullParser
import java.io.File

/** What a person keeps, sends and opens: on the screens, and again after the app was closed. */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class KeepingTest {
  @get:Rule val screen = createComposeRule()
  private val app = ApplicationProvider.getApplicationContext<Application>()

  private fun numbers(engine: Engine) = Parameter.all.associate { p -> p.key to List(p.count) { engine[p, it] } }
  private fun assertSame(one: Synth, other: Synth) {
    val (its, ours) = numbers(one.engine) to numbers(other.engine)
    assertEquals("not the same sound", emptyList<String>(), its.keys.filter { its[it] != ours[it] })
  }
  private fun tap(tag: String) { screen.onNodeWithTag(tag).performClick(); screen.waitForIdle() }

  /** Android's backup stops for the whole app over 25 MB, so a film in it would cost the person their patches. */
  @Test fun theBackupLeavesRecordingsOut() {
    fun left(rules: Int): List<String> {
      val out = ArrayList<String>()
      var place = ""
      app.resources.getXml(rules).use { xml ->
        while (xml.next() != XmlPullParser.END_DOCUMENT) if (xml.eventType == XmlPullParser.START_TAG) {
          if (xml.name == "exclude") out += "$place ${xml.getAttributeValue(null, "domain")} ${xml.getAttributeValue(null, "path")}" else place = xml.name
        }
      }
      return out
    }
    val folder = silentSynth().recorder.folder
    assertEquals(app.filesDir, folder.parentFile)
    assertEquals(listOf("cloud-backup file ${folder.name}/"), left(R.xml.backup))
    assertEquals(listOf("full-backup-content file ${folder.name}/"), left(R.xml.backup_before_12))
    val manifest = File("src/main/AndroidManifest.xml").readText()
    assertTrue("""android:dataExtractionRules="@xml/backup"""" in manifest && """android:fullBackupContent="@xml/backup_before_12"""" in manifest)
  }

  @Test fun aSoundIsSavedRenamedDeletedAndBroughtBack() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithTag("patch-changed", useUnmergedTree = true).assertDoesNotExist()
    synth["bpm"] = 77.0
    screen.waitForIdle()
    screen.onNodeWithTag("patch-changed", useUnmergedTree = true).assertExists()
    tap("patch-save") // in the bar
    screen.onNodeWithTag("name").performTextInput("Night Drive")
    tap("name-done")
    assertEquals(listOf("Night Drive"), synth.yours.map { it.name })
    assertEquals("Night Drive", synth.patch.name)
    assertFalse(synth.isMoved)

    tap("patch")
    screen.onNodeWithText("Your sounds").assertIsDisplayed()
    val id = synth.patch.id
    synth["bpm"] = 99.0
    screen.waitForIdle()
    tap("save") // the same name stands there: it is replaced
    tap("name-done")
    screen.onNodeWithText("Replaced “Night Drive”.").assertIsDisplayed()
    assertEquals("99.0", synth.yours.single().fields["bpm"].toString())
    tap("undo")
    assertEquals("77.0", synth.yours.single().fields["bpm"].toString())

    tap("star-$id")
    screen.onNodeWithTag("patches").performScrollToNode(hasTestTag("star-First Light"))
    tap("star-First Light")
    tap("shelf-Favorites")
    screen.onNodeWithTag("patch-$id").assertIsDisplayed()
    screen.onNodeWithTag("patch-First Light").assertIsDisplayed()
    screen.onNodeWithTag("patch-Glass Strings").assertDoesNotExist()
    screen.picture("android-17-favorites")
    tap("star-First Light")
    screen.onNodeWithTag("patch-First Light").assertDoesNotExist()

    tap("shelf-Yours")
    tap("more-$id")
    screen.onNodeWithText("Rename").performClick()
    screen.onNodeWithTag("name").performTextClearance()
    screen.onNodeWithTag("name").performTextInput("Day Drive")
    tap("name-done")
    assertEquals(listOf("Day Drive"), synth.yours.map { it.name })
    assertEquals("Day Drive", synth.patch.name)
    tap("more-$id")
    screen.onNodeWithText("Delete").performClick()
    screen.waitForIdle()
    assertTrue(synth.yours.isEmpty())
    screen.onNodeWithTag("patches-none").assertIsDisplayed()
    tap("undo")
    assertEquals(listOf("Day Drive"), silentSynth().yours.map { it.name }) // as the app finds it when it is opened again
  }

  @Test fun theAppOpensOnTheSoundItWasLeftOn() {
    val synth = silentSynth()
    synth.load(Patch.shipped.first { it.name == "Deep Sea Echo" })
    synth["masterFilterCutoff"] = 0.4
    synth["volume"] = 0.3
    synth.setFormula(Engine.Axis.X, "w/2 + Math.cos(t*0.3) * w/4")
    synth.turnDrone(true)
    synth.look = synth.look.copy(drift = 0.7)
    synth.keep()
    val again = silentSynth()
    assertEquals("Deep Sea Echo", again.patch.name)
    assertSame(synth, again)
    assertEquals(synth.formulas.toList(), again.formulas.toList())
    assertEquals(synth.look, again.look)
    assertTrue("it no longer knows what was changed", again.isMoved)
    File(app.filesDir, "Last Sound.json").writeText("[[[")
    assertEquals("a damaged file", Patch.shipped[0].name, silentSynth().patch.name)
  }

  private fun sent(): Intent {
    val chooser = shadowOf(app).nextStartedActivity
    assertEquals(Intent.ACTION_CHOOSER, chooser.action)
    @Suppress("DEPRECATION") return chooser.getParcelableExtra(Intent.EXTRA_INTENT)!!
  }

  @Test fun aLinkBringsTheSameSound() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    synth["bpm"] = 77.0
    tap("patch")
    tap("share")
    screen.onNodeWithText("Share a link").performClick()
    val sent = sent()
    assertEquals("text/plain", sent.type)
    assertTrue(sent.getStringExtra(Intent.EXTRA_TEXT)!!.startsWith("https://"))
    // Shared to this app, it is the patch in it.
    val other = silentSynth()
    val words = runBlocking { other.open(sent.patchGiven(app)!!) }
    assertEquals("Opened “First Light”.", words)
    assertSame(synth, other)
    assertFalse(other.patch.id == "First Light")
    // One that is cut short says so, and changes nothing.
    val short = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, sent.getStringExtra(Intent.EXTRA_TEXT)!!.dropLast(9))
    assertEquals(PatchFile.Problem.DAMAGED_LINK.words, runBlocking { other.open(short.patchGiven(app)!!) })
    assertSame(synth, other)
    assertNull(Intent(Intent.ACTION_MAIN).patchGiven(app))
  }

  @Test fun aFileBringsTheSoundAndItsPictureAndKeepsWhatWasThere() {
    val synth = silentSynth()
    synth.show(Picture.demos[2])
    synth["bpm"] = 77.0
    val file = Sending.file(app, synth.sound, Picture.of(app.assets, synth.scene, tall = true)!!.image)
    @Suppress("DEPRECATION") val sent = file.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)!!
    @Suppress("DEPRECATION") val at = sent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)!!
    assertEquals("content", at.scheme)
    val other = silentSynth()
    other["bpm"] = 140.0
    val words = runBlocking { other.open(sent.patchGiven(app)!!) }
    assertEquals("Opened “First Light”. Your sound before it is saved as “Before First Light”.", words)
    assertEquals("140.0", other.yours.single().fields["bpm"].toString())
    assertEquals(77.0, other["bpm"], 0.0)
    assertTrue(other.scene is Picture.Photo)
    // Not a file of the app's own by its path, and not one that is no patch.
    val own = Intent(Intent.ACTION_VIEW, Uri.fromFile(File(app.filesDir, "Last Sound.json")))
    assertEquals(PatchFile.Problem.NO_LINK.words, runBlocking { other.open(own.patchGiven(app)!!) })
  }
}
