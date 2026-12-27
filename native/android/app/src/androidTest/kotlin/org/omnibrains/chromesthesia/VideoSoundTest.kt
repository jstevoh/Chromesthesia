package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.kit.MovieLoop
import java.io.File
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/** A video's own sound comes out of the engine, at the picture's place, round after round. After aVideosSoundGoesThroughTheEngine in Swift. */
@RunWith(AndroidJUnit4::class)
class VideoSoundTest {
  private val rate = 48_000

  /** 3 s, and from its second 1 on a tone. */
  private fun video(): File = File(InstrumentationRegistry.getInstrumentation().targetContext.cacheDir, "tone.mp4").also { file ->
    val block = rate / 30
    val film = FilmFile(file, rate, 360, 640, 1_000_000)
    val picture = Bitmap.createBitmap(360, 640, Bitmap.Config.ARGB_8888)
    for (nth in 0..<90) {
      film.hear(FloatArray(block * 2) { val at = nth * block + it / 2; if (at < rate) 0f else (0.25 * sin(2 * PI * 1000 * at / rate)).toFloat() }, block)
      picture.eraseColor(Color.rgb(nth * 2, 40, 90))
      film.show(picture, nth / 30.0)
    }
    film.close()
  }

  @Test fun itIsHeardWhereThePictureIs() {
    val file = video()
    ActivityScenario.launch(MainActivity::class.java).use { app ->
      lateinit var synth: Synth
      app.onActivity { synth = it.synth }
      val main = Handler(Looper.getMainLooper())
      fun <T> onMain(ask: () -> T): T = FutureTask(ask).also { main.post(it) }.get(20, TimeUnit.SECONDS)
      onMain {
        synth["isSynthMatrixEnabled"] = 0.0
        synth.show(Picture.Video("A tone", Uri.fromFile(file)))
        synth.play()
      }
      while (onMain { synth.movie } == null) Thread.sleep(50)
      val movie = onMain { synth.movie!! }
      val out = synth.speakers

      // What is heard, and where the picture was by the clock.
      fun listen(seconds: Double): Pair<List<Double>, List<VideoSound.Clock>> {
        val heard = ArrayList<Float>()
        val places = ArrayList<VideoSound.Clock>()
        val room = FloatArray(9_600)
        out.listen(true)
        val until = System.nanoTime() + (seconds * 1e9).toLong()
        while (System.nanoTime() < until) {
          val count = out.take(room)
          for (k in 0..<maxOf(count, 0)) heard += room[k * 2]
          movie.sound?.clock?.let { if (places.lastOrNull() != it) places += it }
          Thread.sleep(5)
        }
        out.listen(false)
        val first = out.start!! + out.heardFrom!!
        // The tone, by hundredths of a second. It begins where it is there and wasn't for a tenth of a second before.
        val levels = heard.chunked(480).filter { it.size == 480 }.map { part ->
          hypot(part.indices.sumOf { part[it] * cos(2 * PI * 1000 * it / rate) }, part.indices.sumOf { part[it] * sin(2 * PI * 1000 * it / rate) }) / 240
        }
        println("a video's sound: ${heard.size / rate.toDouble()} s heard, the tone at most ${levels.maxOrNull()}, ${places.size} places")
        return levels.indices.filter { it >= 10 && levels[it] > 0.06 && levels.subList(it - 10, it).all { before -> before < 0.06 } }.map { first + it / 100.0 } to places
      }
      /** When the picture came to `place`. */
      fun passages(of: Double, places: List<VideoSound.Clock>) = places.zipWithNext().filter { (a, b) -> a.place < of && b.place >= of && b.at - a.at < 0.5 }.map { (_, b) -> b.at - (b.place - of) }

      Thread.sleep(500)
      val (tones, places) = listen(10.0)
      val passed = passages(1.0, places)
      println("the picture came to 1 s at ${passed.map { it - places[0].at }}, the tone began at ${tones.map { it - places[0].at }}; ${movie.sound!!.pieces} pieces, ${movie.sound!!.restarts} restarts")
      val inTime = passed.dropLast(1)
      assertTrue("$passed", inTime.size >= 2)
      val late = inTime.map { at -> tones.map { it - at }.minByOrNull { abs(it) } ?: 99.0 }
      println("seconds a video's sound is behind its picture: $late")
      assertTrue("$late", late.all { abs(it) < 0.1 })

      // A part of it, round and round.
      onMain { movie.turn(MovieLoop(0.5, 1.5)) }
      Thread.sleep(1_500)
      val (again, around) = listen(6.0)
      println("in a loop of 1 s the picture was at ${around.minOf { it.place }} to ${around.maxOf { it.place }}, and the tone began ${again.size} times")
      assertTrue(around.all { it.place > 0.3 && it.place < 1.8 })
      assertTrue("${again.size} times", again.size in 3..7)

      onMain { movie.loopsAll(); movie.isMuted = true }
      Thread.sleep(500)
      assertEquals("it sounds though it is muted", 0, listen(4.0).first.size)
      onMain { movie.isMuted = false; synth.show(Picture.demos.first()) }
      Thread.sleep(1_000)
      assertEquals("it goes on after its video", 0, listen(4.0).first.size)
      onMain { synth.stop() }
    }
  }
}
