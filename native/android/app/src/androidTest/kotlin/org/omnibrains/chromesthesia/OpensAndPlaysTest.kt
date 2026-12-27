package org.omnibrains.chromesthesia

import android.os.Handler
import android.os.Looper
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.rule.GrantPermissionRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

/** The whole way on a device: the app opens, Play makes the speakers take sound that is not silence, the points move, Stop stops. */
@RunWith(AndroidJUnit4::class)
class OpensAndPlaysTest {
  @get:Rule val leave: GrantPermissionRule = GrantPermissionRule.grant(android.Manifest.permission.CAMERA)

  private fun pictures(file: java.io.File): Int = android.media.MediaExtractor().run {
    setDataSource(file.path)
    selectTrack((0..<trackCount).first { getTrackFormat(it).getString(android.media.MediaFormat.KEY_MIME)!!.startsWith("video/") })
    var count = 0
    while (sampleTime >= 0) { count++; advance() }
    release()
    count
  }

  @Test fun playsAndStops() {
    ActivityScenario.launch(MainActivity::class.java).use { app ->
      lateinit var synth: Synth
      // Not by app.onActivity: that waits until the app has nothing to do, and while it plays it draws all the time.
      val main = Handler(Looper.getMainLooper())
      fun <T> onMain(ask: () -> T): T = try { FutureTask(ask).also { main.post(it) }.get(20, TimeUnit.SECONDS) } catch (e: java.util.concurrent.TimeoutException) {
        // Where everyone stands. Closing the app would wait for the main thread too, and nothing would ever be said.
        for ((thread, at) in Thread.getAllStackTraces()) if (at.isNotEmpty()) println("${thread.name} (${thread.state}): ${at.take(14).joinToString(" < ") { "${it.className.substringAfterLast('.')}.${it.methodName}:${it.lineNumber}" }}")
        Runtime.getRuntime().halt(3)
        throw e
      }
      app.onActivity { synth = it.synth }
      val context = androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().targetContext
      fun points() = onMain { FloatArray(128).also { synth.engine.read(it) } }

      Thread.sleep(1_000)
      assertEquals(0.0, synth.speakers.played, 0.0)
      onMain { synth.play() }
      assertEquals(null, synth.trouble)
      Thread.sleep(1_000)
      val before = points()
      var peak = 0f
      repeat(30) { Thread.sleep(100); peak = maxOf(peak, onMain { synth.engine.peak() }) }
      val after = points()
      val played = synth.speakers.played
      println("played $played s, loudest $peak")
      assertTrue("the speakers took $played s in 4", played > 2.0)
      assertTrue("silence: $peak", peak > 0.01f)
      assertTrue("the points stand still", before.indices.any { kotlin.math.abs(before[it] - after[it]) > 0.01f })

      // A video's frames reach the engine, and what moves in them plays.
      onMain { synth.show(Picture.films.first()); synth["soundMode"] = 3.0 }
      Thread.sleep(3_000)
      val then = onMain { synth.colors }
      Thread.sleep(2_000)
      println("the video's colors: ${then.map { it.share }}, then ${onMain { synth.colors }.map { it.share }}")
      assertEquals(null, synth.trouble)
      assertTrue("the video stands still for the engine", then != onMain { synth.colors })

      val place = onMain { synth.movie!!.run { look(); seconds } }
      assertTrue("the video is at $place s of ${onMain { synth.movie!!.length }}", place > 0.5f)
      onMain { synth.movie!!.go(1f); synth.movie!!.isMuted = true }

      // The camera too. The emulator's shows a room or a pattern, so that it is no longer the video is all that can be asked.
      val video = onMain { synth.seen }
      onMain { synth.show(Picture.Camera(facesPerson = false)) }
      // In 5 s no frame had come on GitHub’s machine, where the phone's camera and its drawing are both worked out by hand.
      var waited = 0
      while (waited < 60 && onMain { synth.seen === video && synth.trouble == null }) { Thread.sleep(1_000); waited += 1 }
      assertEquals(null, synth.trouble)
      assertEquals("the video is let go of", null, onMain { synth.movie })
      assertTrue("no frame came from the camera in $waited s", onMain { synth.seen !== video })
      println("the camera's first frame after $waited s")
      println("the camera's colors: ${onMain { synth.colors }}")

      // Films: one of what is played, the video with its points, and one that is made without waiting.
      fun film(what: String, make: () -> Unit): Recorder.Take {
        val before = onMain { synth.recorder.takes.size }
        val asked = System.nanoTime()
        make()
        while (onMain { synth.recorder.run { isBusy || takes.size == before } }) {
          assertTrue("$what: 180 s, and only ${onMain { synth.recorder.done }} of it is there", System.nanoTime() - asked < 180_000_000_000)
          assertEquals(what, null, onMain { synth.recorder.trouble })
          Thread.sleep(200)
        }
        assertEquals(what, null, onMain { synth.recorder.trouble })
        return onMain { synth.recorder.takes.first() }.also { println("$what: ${it.seconds} s, ${it.bytes} bytes, made in ${(System.nanoTime() - asked) / 1_000_000} ms, ${pictures(it.file)} pictures") }
      }
      onMain { synth.show(Picture.films.first()) }
      Thread.sleep(2_000)
      val live = film("a film of what is played") {
        onMain { synth.recorder.start(Recorder.Kind.FILM) }
        Thread.sleep(6_000)
        println("${onMain { synth.recorder.seconds }} s recorded after 6 s")
        onMain { synth.recorder.finish() }
      }
      assertTrue("${live.seconds} s", live.seconds > 2)
      val look = android.media.MediaMetadataRetriever().apply { setDataSource(live.file.path) }
      val shown = look.getFrameAtTime(1_500_000)!!
      look.release()
      java.io.FileOutputStream(java.io.File(context.getExternalFilesDir(null), "film.png")).use { shown.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
      val middle = List(200) { shown.getPixel(shown.width * (it % 20 + 1) / 22, shown.height * (it / 20 + 1) / 12) }
      assertTrue("the film is black", middle.count { android.graphics.Color.luminance(it) > 0.02f } > 50)
      onMain { synth.show(Picture.demos.first()) }
      val made = film("a film without waiting") { onMain { synth.recorder.export(10, org.omnibrains.chromesthesia.kit.FilmPlan(540, 960, 10, 4_000_000) /* the emulator encodes by hand, on the machine's own processor */) } }
      assertEquals(10.0, made.seconds, 0.1)
      assertEquals(300, pictures(made.file))

      onMain { synth.stop() }
      Thread.sleep(3_000)
      val still = synth.speakers.played
      Thread.sleep(500)
      assertEquals("the speakers go on", still, synth.speakers.played, 0.0)
    }
  }
}
