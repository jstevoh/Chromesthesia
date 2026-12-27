package org.omnibrains.chromesthesia.kit

import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ClockLineTest {
  private val quarter = 60 / 97.0
  private fun nanos(second: Double) = ((1_000 + second) * 1e9).toLong()

  @Test fun whatComesBeforeTheSpeakersRunIsNotLost() = Engine(48_000.0).use { engine ->
    var start: Double? = null
    val line = ClockLine(engine) { start }
    engine.followClock(true)
    line.take(0xFA, 0, 0, nanos(0.0))
    for (pulse in 0..<12) line.take(0xF8, 0, 0, nanos(pulse * quarter / 24))
    assertNull(engine.clockTempo, "nobody can say yet when that was")
    start = 1_000.2 // the speakers began 0.2 s after it said Start
    for (pulse in 12..<48) line.take(0xF8, 0, 0, nanos(pulse * quarter / 24))
    val tempo = assertNotNull(engine.clockTempo)
    assertTrue(abs(tempo - 97) < 0.01, "$tempo")
    line.forget()
    assertNull(engine.clockTempo)
  }

  /** Two engines, one after the other: what the first sends, the second follows, and then sends the same. */
  @Test fun oneEngineFollowsAnother() {
    fun sent(bpm: Double, said: List<Engine.MidiMessage>?): List<Engine.MidiMessage> = Engine(48_000.0).use { engine ->
      engine[Parameter.named("bpm")] = bpm
      val line = ClockLine(engine) { 1_000.0 }
      if (said == null) engine.sendClock(true) else engine.followClock(true)
      engine.setPlaying(true)
      val left = FloatArray(480)
      val waiting = ArrayDeque(said.orEmpty())
      buildList { repeat(300) { nth ->
        while (waiting.isNotEmpty() && waiting.first().at < nth / 100.0) waiting.removeFirst().let { line.take(it.status, it.a, it.b, nanos(it.at)) }
        engine.render(left, left.copyOf())
        addAll(engine.takeMidi())
        if (said != null && nth == 299) assertEquals(97.0, engine.clockTempo!!, 0.05)
      } }
    }
    val first = sent(97.0, null)
    assertEquals(1, first.count { it.status == 0xFA })
    val pulses = first.filter { it.status == 0xF8 }.map { it.at }
    assertTrue(pulses.size in 112..122, "${pulses.size} pulses in 3 s")
    assertTrue(pulses.zipWithNext().all { (a, b) -> abs(b - a - quarter / 24) < 0.001 })
    sent(140.0, first)
  }
}
