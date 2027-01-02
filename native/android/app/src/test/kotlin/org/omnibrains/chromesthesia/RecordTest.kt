package org.omnibrains.chromesthesia

import android.app.Application
import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.kit.PictureFilter
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.math.abs

/** Recording without a phone: the sound's file, the page, and the pictures of a film before the encoder, which only a phone or an emulator has. */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class RecordTest {
  @get:Rule val screen = createComposeRule()
  private val app get() = ApplicationProvider.getApplicationContext<Application>()
  private val files get() = File(app.filesDir, "Recordings").listFiles().orEmpty().toList()

  /** A file is made on a thread of its own, so the clock of the test doesn't tell. */
  private fun until(what: String, isSo: () -> Boolean) {
    val asked = System.nanoTime()
    while (!isSo()) {
      assertTrue("20 s, and still not: $what", System.nanoTime() - asked < 20_000_000_000)
      screen.mainClock.advanceTimeBy(50)
      shadowOf(android.os.Looper.getMainLooper()).idle()
      Thread.sleep(5)
    }
  }

  @Test fun recordsTheSoundThatIsPlayed() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.mainClock.autoAdvance = false
    screen.onNodeWithTag("record").performClick()
    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithContentDescription("Make: Sound").performClick()
    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithTag("record-start").performScrollTo().performClick()
    assertTrue("it plays too", synth.isPlaying)
    val peak = synth.silent.play(2.0)
    until("two seconds are recorded") { abs(synth.recorder.seconds - 2) < 0.001 }
    screen.onNodeWithTag("record-page").assertDoesNotExist()
    screen.mainClock.advanceTimeBy(100) // it counts by the second, and the screen may still show the first
    screen.onNodeWithTag("recorded").assertTextContains("0:02")
    screen.picture("android-11-recording")
    synth.silent.play(0.5)
    screen.onNodeWithContentDescription("Stop recording").performClick()
    until("the file is in the list") { synth.recorder.takes.size == 1 }
    val take = synth.recorder.takes.single()
    assertEquals(2.5, take.seconds, 0.001)
    val bytes = take.file.readBytes()
    val loudest = (44..<bytes.size step 3).maxOf { abs((bytes[it].toInt() and 0xFF) or (bytes[it + 1].toInt() and 0xFF shl 8) or (bytes[it + 2].toInt() shl 16)) } / 8_388_607f
    assertTrue("$loudest in the file and $peak played", loudest >= peak - 1e-4f && peak > 0.01f)
    assertTrue("the music goes on", synth.isPlaying)

    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithTag("take").performScrollTo().assertIsDisplayed()
    screen.picture("android-12-recordings")
    screen.onNodeWithTag("take-share").performClick()
    val sent = shadowOf(app).nextStartedActivity.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)!!
    assertEquals("audio/wav", sent.type)
    assertEquals("content", sent.clipData!!.getItemAt(0).uri.scheme)
    screen.onNodeWithTag("take-more").performClick()
    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithText("Delete").performClick()
    screen.mainClock.advanceTimeBy(600)
    screen.onNodeWithTag("take-delete").performClick()
    screen.mainClock.advanceTimeBy(600)
    assertTrue(synth.recorder.takes.isEmpty() && files.isEmpty())
  }

  @Test fun exportsTheSoundWithoutWaiting() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    synth.recorder.export(10)
    screen.mainClock.autoAdvance = false
    until("the export is done") { synth.recorder.takes.size == 1 }
    assertNull(synth.recorder.trouble)
    assertNull(synth.recorder.done)
    assertEquals(10.0, synth.recorder.takes.single().seconds, 1e-6)
    assertFalse("nothing is heard of it", synth.isPlaying)
    assertEquals(0.0, synth.silent.played, 0.0)
    synth.recorder.export(3600)
    until("it is on its way") { (synth.recorder.done ?: 0.0) > 0 }
    synth.recorder.cancelExport()
    until("it is given up") { synth.recorder.done == null }
    assertEquals("nothing is left of it", 1, files.size)
  }

  @Test fun nothingPlayedIsNoRecording() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    synth.recorder.start(Recorder.Kind.SOUND)
    synth.recorder.finish()
    screen.mainClock.autoAdvance = false
    until("it says so") { synth.recorder.trouble != null }
    assertEquals("Nothing was played, so nothing was recorded.", synth.recorder.trouble)
    assertTrue(files.isEmpty())
  }

  @Test fun theLastNotesAreInIt() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.mainClock.autoAdvance = false
    synth.recorder.start(Recorder.Kind.SOUND)
    synth.silent.play(1.0)
    synth.stop()
    synth.silent.play(1.0)
    assertTrue(synth.recorder.isRecording)
    shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(2_100))
    until("the recording ends by itself") { synth.recorder.takes.size == 1 }
    assertEquals(2.0, synth.recorder.takes.single().seconds, 0.001)
  }

  @Test fun aFilmShowsThePictureItsPointsAndItsFilter() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    synth.play()
    synth.silent.play(1.0)
    val picture = Picture.of(app.assets, Picture.demos[0], tall = true)!!.image
    val art = FilmArt(app, 1080, 1920)
    val shot = synth.shot()
    assertTrue("${shot.points.size} points", shot.points.count { it.hertz != null } > 3)
    art.show(picture, PictureFilter.plain)
    val bare = art.draw(Shot(1.0, emptyList(), null, shot.style, shot.scene, shot.filter), 1.0).copy(android.graphics.Bitmap.Config.ARGB_8888, false)
    val plays = art.draw(shot, 1.0).copy(android.graphics.Bitmap.Config.ARGB_8888, false)
    save(plays, "android-13-film")
    val began = System.nanoTime()
    repeat(60) { art.draw(shot, 1.0 + it / 30.0) }
    println("a film's picture takes ${(System.nanoTime() - began) / 60_000_000} ms to draw")
    fun away(x: Int, y: Int, a: android.graphics.Bitmap, b: android.graphics.Bitmap) = listOf(16, 8, 0).sumOf { abs((a.getPixel(x, y) shr it and 0xFF) - (b.getPixel(x, y) shr it and 0xFF)) }
    val changed = shot.points.count { away((it.x * 1080).toInt().coerceIn(0, 1079), (it.y * 1920).toInt().coerceIn(0, 1919), bare, plays) > 30 }
    assertTrue("$changed of ${shot.points.size} points are drawn", changed >= shot.points.size - 2) // one may stand on something as white as itself
    // Blurred, two neighbors are more alike, and the picture is still the same picture.
    art.show(picture, PictureFilter.all.first { it.blur > 1 })
    val soft = art.draw(Shot(1.0, emptyList(), null, shot.style, shot.scene, shot.filter), 1.0).copy(android.graphics.Bitmap.Config.ARGB_8888, false)
    val places = (0..<2_000).map { (it * 37 % 1000 + 20) to (it * 91 % 1850 + 20) }
    fun rough(a: android.graphics.Bitmap) = places.sumOf { (x, y) -> listOf(16, 8, 0).sumOf { abs((a.getPixel(x, y) shr it and 0xFF) - (a.getPixel(x + 3, y) shr it and 0xFF)) } }
    val (sharp, blurred) = rough(bare) to rough(soft)
    val apart = places.sumOf { (x, y) -> away(x, y, bare, soft) } / 3.0 / places.size
    println("neighbors are $sharp apart, blurred $blurred; the blurred picture is $apart of 255 away")
    assertTrue(blurred < sharp * 0.8 && apart < 6)
  }
  private fun save(picture: android.graphics.Bitmap, name: String) = File(System.getProperty("pictures")!!, "$name.png").apply { parentFile!!.mkdirs() }.outputStream().use { picture.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }

  @Test fun offersWhatThePlaceTakes() {
    val synth = silentSynth()
    screen.setContent { MainScreen(synth) }
    screen.onNodeWithTag("record").performClick()
    screen.onNodeWithContentDescription("Make: Video").performClick()
    screen.onNodeWithTag("export-place").performScrollTo().performClick()
    screen.onNodeWithText("YouTube").performClick()
    screen.onNodeWithTag("export-4K").performScrollTo().performClick()
    screen.onNodeWithText("3840 × 2160", substring = true).performScrollTo().assertIsDisplayed()
    screen.picture("android-14-export")
    screen.onNodeWithTag("export-place").performScrollTo().performClick()
    screen.onNodeWithText("TikTok").performClick()
    screen.onNodeWithTag("export-4K").assertDoesNotExist()
    screen.onNodeWithText("1080 × 1920", substring = true).performScrollTo().assertIsDisplayed()
    screen.onNodeWithTag("record-close").performClick()
    synth.show(Picture.films[0])
    screen.onNodeWithTag("record").performClick()
    screen.onNodeWithTag("export").assertDoesNotExist()
    screen.onNodeWithTag("record-start").performScrollTo().assertIsDisplayed()
  }
}
