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

  @Test fun playsAndStops() {
    ActivityScenario.launch(MainActivity::class.java).use { app ->
      lateinit var synth: Synth
      // Not by app.onActivity: that waits until the app has nothing to do, and while it plays it draws all the time.
      val main = Handler(Looper.getMainLooper())
      fun <T> onMain(ask: () -> T): T = FutureTask(ask).also { main.post(it) }.get(20, TimeUnit.SECONDS)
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

      onMain { synth.stop() }
      Thread.sleep(3_000)
      val still = synth.speakers.played
      Thread.sleep(500)
      assertEquals("the speakers go on", still, synth.speakers.played, 0.0)
    }
  }
}
