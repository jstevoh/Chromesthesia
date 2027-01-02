package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import android.graphics.Color
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.kit.FilmPlan
import org.omnibrains.chromesthesia.kit.MovieLoop
import java.io.File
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
    onThePhone {
      onMain {
        synth["isSynthMatrixEnabled"] = 0.0
        synth.show(Picture.Video("A tone", Uri.fromFile(file)))
        synth.play()
      }
      repeat(400) { if (onMain { synth.movie } == null) Thread.sleep(50) }
      val movie = onMain { synth.movie!! }
      val out = synth.speakers

      // From when on a tone that begins can be told from one that was there already: it takes a tenth of a second of quiet before it, and
      // the first of what is heard leaves the speakers their whole way (0.19 s in the emulator) after the listening began. A picture that
      // came to its place 0.20 s after that had its tone 0.04 s into what was heard, and the test took the next round's for it, 3.41 s late.
      var tellsFrom = 0.0
      // What is heard, and where the picture was by the clock.
      fun listen(seconds: Double): Pair<List<Double>, List<VideoSound.Clock>> {
        val heard = ArrayList<Float>()
        // When second 0 of the sound was heard, as told at each piece, and the first of its samples. It is asked again and again: when the
        // speakers stand still for a moment it moves on by as much, and asked once at the end it put all that was heard before that later than
        // it was. On a run at GitHub that heard 9.81 s in 10, the tone seemed 0.17 to 0.21 s late; on those that heard all, 0.06 to 0.10.
        val begins = ArrayList<Pair<Int, Double>>()
        val places = ArrayList<VideoSound.Clock>()
        val room = FloatArray(9_600)
        out.listen(true)
        val until = System.nanoTime() + (seconds * 1e9).toLong()
        while (System.nanoTime() < until) {
          val count = out.take(room)
          if (count > 0) out.start?.let { begins += heard.size to it }
          for (k in 0..<maxOf(count, 0)) heard += room[k * 2]
          movie.sound?.clock?.let { if (places.lastOrNull() != it) places += it }
          Thread.sleep(5)
        }
        out.listen(false)
        val from = out.heardFrom!!
        fun time(sample: Int) = (begins.lastOrNull { it.first <= sample } ?: begins.first()).second + from + sample / rate.toDouble()
        tellsFrom = time(10 * 480) + 0.1 // a tone may be that much sooner than its picture
        // The tone, by hundredths of a second. It begins where it is there and wasn't for a tenth of a second before.
        val levels = heard.chunked(480).filter { it.size == 480 }.map { part ->
          hypot(part.indices.sumOf { part[it] * cos(2 * PI * 1000 * it / rate) }, part.indices.sumOf { part[it] * sin(2 * PI * 1000 * it / rate) }) / 240
        }
        println("a video's sound: ${heard.size / rate.toDouble()} s heard, the tone at most ${levels.maxOrNull()}, ${places.size} places, the speakers stood still for ${begins.last().second - begins.first().second} s")
        return levels.indices.filter { it >= 10 && levels[it] > 0.06 && levels.subList(it - 10, it).all { before -> before < 0.06 } }.map { time(it * 480) } to places
      }
      /** When the picture came to `place`. */
      fun passages(of: Double, places: List<VideoSound.Clock>) = places.zipWithNext().filter { (a, b) -> a.place < of && b.place >= of && b.at - a.at < 0.5 }.map { (_, b) -> b.at - (b.place - of) }

      Thread.sleep(500)
      val (tones, places) = listen(13.0) // three rounds and a bit, whatever the first and the last of them lose
      val passed = passages(1.0, places).filter { it > tellsFrom }
      println("the picture came to 1 s at ${passed.map { it - places[0].at }}, the tone began at ${tones.map { it - places[0].at }}; ${movie.sound!!.pieces} pieces, ${movie.sound!!.restarts} restarts, ${movie.sound!!.way} s from the engine to the ear")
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

      // A film of it that is made without playing it: the same places, and the colors it was made with.
      onMain { movie.isMuted = false; synth.recorder.export(6, FilmPlan(360, 640, 6, 1_000_000)) }
      val asked = System.nanoTime()
      while (onMain { synth.recorder.run { isBusy || takes.isEmpty() && trouble == null } }) { assertTrue("60 s", System.nanoTime() - asked < 60_000_000_000); Thread.sleep(100) }
      assertEquals(null, onMain { synth.recorder.trouble })
      val made = onMain { synth.recorder.takes.first() }.file
      val begins = SoundTrack { it.setDataSource(made.path) }.use { track ->
        track.seek(0.0)
        val all = ArrayList<Float>()
        while (track.next()) for (k in 0..<track.count) all += track.left[k]
        // The most in each of the tone's waves, for one place in a wave may be where it is always zero.
        val most = all.chunked(48).map { wave -> wave.maxOf { abs(it) } }
        println("the film's sound: ${all.size / rate.toDouble()} s, at most ${most.maxOrNull()}")
        most.indices.filter { k -> k >= 100 && most[k] > 0.05f && most.subList(k - 100, k).all { it < 0.05f } }.map { it / 1000.0 }
      }
      val look = MediaMetadataRetriever().apply { setDataSource(made.path) }
      val reds = listOf(0.5, 2.0, 3.5, 5.0).map { at -> look.getFrameAtTime((at * 1e6 + 5_000).toLong(), MediaMetadataRetriever.OPTION_CLOSEST)!!.getPixel(8, 8).let { Triple(Color.red(it), Color.green(it), Color.blue(it)) } }
      look.release()
      println("a film of a video, made in ${(System.nanoTime() - asked) / 1_000_000} ms: the tone begins at $begins s, the colors at 0.5, 2, 3.5 and 5 s are $reds")
      assertEquals(2, begins.size)
      assertEquals(1.0, begins[0], 0.02)
      assertEquals(4.0, begins[1], 0.02)
      for ((nth, red) in listOf(30, 120, 30, 120).withIndex()) reds[nth].let { (r, g, b) -> assertTrue("$reds", abs(r - red) < 14 && abs(g - 40) < 14 && abs(b - 90) < 14) }

      onMain { synth.show(Picture.demos.first()) }
      Thread.sleep(1_000)
      assertEquals("it goes on after its video", 0, listen(4.0).first.size)
    }
  }
}
