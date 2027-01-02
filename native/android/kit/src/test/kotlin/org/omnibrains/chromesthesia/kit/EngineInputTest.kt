package org.omnibrains.chromesthesia.kit

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class EngineInputTest {
  /** A video of 2 s with a tone from its second 1 on, three rounds of it, handed over 0.3 s ahead as the app does. */
  @Test fun aTonePlaysAtItsPlaceRoundAfterRound() = Engine(48_000.0).use { engine ->
    engine[Parameter.named("isSynthMatrixEnabled")] = 0.0
    engine[Parameter.named("volume")] = 1.0
    engine.setInput(1.0, throughEffects = false)
    val rate = 44_100
    val input = engine.input(rate.toDouble())
    engine.plug(input)
    engine.setPlaying(true)
    val loop = MovieLoop(0.0, 2.0)
    val piece = FloatArray(1_024)
    val out = FloatArray(480)
    val heard = mutableListOf<Float>()
    var next = 0
    for (block in 0..<600) {
      val now = block / 100.0 % 2
      while (true) {
        val count = minOf(piece.size, 2 * rate - next)
        val ahead = loop.until((next + count) / rate.toDouble(), now)
        if (ahead > loop.lead) break
        for (k in 0..<count) piece[k] = if (next + k < rate) 0f else (0.25 * sin(2 * PI * 1000 * (next + k) / rate)).toFloat()
        input.write(piece, piece, count, ahead, isFresh = next == 0)
        next = (next + count) % (2 * rate)
      }
      engine.render(out, out.copyOf())
      heard += out.toList()
    }
    input.close() // the engine still has it
    engine.render(out, out.copyOf())
    fun loudest(from: Double, to: Double) = heard.subList((from * 48_000).toInt(), (to * 48_000).toInt()).maxOf { abs(it) }
    for (round in 0..2) {
      assertTrue(loudest(2.0 * round + 0.1, 2.0 * round + 0.97) < 0.001f, "round $round isn't silent before the tone")
      assertTrue(abs(loudest(2.0 * round + 1.1, 2.0 * round + 1.9) - 0.25f) < 0.02f, "${loudest(2.0 * round + 1.1, 2.0 * round + 1.9)}")
      val begins = heard.subList((2 * round + 0.5).times(48_000).toInt(), heard.size).indexOfFirst { abs(it) > 0.05f } / 48_000.0 + 0.5
      assertEquals(1.0, begins, 0.02)
    }
  }

  @Test fun theWayRoundALoop() {
    val loop = MovieLoop(2.0, 4.0)
    assertEquals(0.3, loop.until(2.1, 3.8), 1e-9)   // the start, from just before the end
    assertEquals(-0.2, loop.until(3.9, 2.1), 1e-9)  // over already
    assertEquals(0.5, loop.until(3.5, 3.0), 1e-9)
    assertEquals(-5.0, loop.until(3.0, 8.0), 1e-9)  // from outside there is no way round
    assertEquals(0.1, MovieLoop(1.0, 1.25).lead, 1e-9)
  }
  @Test fun aLoopIsNeverTooShort() {
    val whole = MovieLoop(0.0, 10.0)
    assertEquals(MovieLoop(3.0, 10.0), whole.startingAt(3.0, 10.0))
    assertEquals(MovieLoop(3.0, 5.0), whole.startingAt(3.0, 10.0).endingAt(5.0, 10.0))
    assertEquals(MovieLoop(6.0, 6.25), MovieLoop(3.0, 5.0).startingAt(6.0, 10.0))
    assertEquals(MovieLoop(9.75, 10.0), whole.startingAt(10.0, 10.0))
    assertEquals(MovieLoop(0.0, 0.25), whole.endingAt(0.0, 10.0))
    assertEquals(MovieLoop(0.75, 1.0), MovieLoop(3.0, 5.0).endingAt(1.0, 10.0))
  }

  @Test fun manyChannelsAsTwo() {
    val left = FloatArray(4)
    val right = FloatArray(4)
    fun shorts(vararg all: Int) = ByteBuffer.allocateDirect(all.size * 2).order(ByteOrder.nativeOrder()).also { for (one in all) it.putShort(one.toShort()); it.flip() }
    assertEquals(2, unweave(shorts(16_384, -16_384, 8_192, 0), false, 2, left, right))
    assertEquals(listOf(0.5f, 0.25f, -0.5f, 0f), left.take(2) + right.take(2))
    assertEquals(2, unweave(shorts(16_384, 8_192), false, 1, left, right))
    assertEquals(left.take(2), right.take(2))
    val six = ByteBuffer.allocateDirect(24).order(ByteOrder.nativeOrder()).also { for (one in listOf(0.1f, 0.2f, 0.1f, 1f, 0.2f, 0.3f)) it.putFloat(one); it.flip() }
    assertEquals(1, unweave(six, true, 6, left, right))
    assertEquals(0.1f + 0.7071f * 0.3f, left[0], 1e-6f)
    assertEquals(0.2f + 0.7071f * 0.4f, right[0], 1e-6f)
  }
}
