package org.omnibrains.chromesthesia

import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** The whole way on a device: the app opens, Play makes the speakers take sound that is not silence, the points move, Stop stops. */
@RunWith(AndroidJUnit4::class)
class OpensAndPlaysTest {
  @Test fun playsAndStops() {
    ActivityScenario.launch(MainActivity::class.java).use { app ->
      lateinit var synth: Synth
      fun <T> onMain(ask: () -> T): T { var got: Result<T>? = null; app.onActivity { got = runCatching(ask) }; return got!!.getOrThrow() }
      app.onActivity { synth = it.synth }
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

      onMain { synth.stop() }
      Thread.sleep(3_000)
      val still = synth.speakers.played
      Thread.sleep(500)
      assertEquals("the speakers go on", still, synth.speakers.played, 0.0)
    }
  }
}
