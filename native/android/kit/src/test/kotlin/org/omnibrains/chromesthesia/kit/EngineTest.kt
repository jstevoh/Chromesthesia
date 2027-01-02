package org.omnibrains.chromesthesia.kit

import java.nio.ByteBuffer
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** What the engine tells of itself, besides its sound. The left half of the picture is red and the right half blue. */
class EngineTest {
  private val side = 64
  private val halves = ByteArray(side * side * 4) { at -> (when (at % 4) { 0 -> if (at / 4 % side < side / 2) 230 else 20; 2 -> if (at / 4 % side < side / 2) 20 else 230; 3 -> 255; else -> 20 }).toByte() }
  private fun played(mode: String, seconds: Double = 0.5, first: Engine.() -> Unit = {}, look: Engine.() -> Unit) = Engine(48_000.0).use { engine ->
    val parameter = Parameter.named("soundMode")
    engine[parameter] = parameter.choices.indexOf(mode).also { assertTrue(it >= 0) }.toDouble()
    engine.setPicture(halves, side, side)
    engine.first()
    engine.setPlaying(true)
    val left = FloatArray(480)
    repeat((seconds * 100).toInt()) { engine.render(left, FloatArray(480)) }
    engine.look()
  }

  @Test fun aPictureOfTwoColorsHasTwoInstruments() = played("colour") {
    val colors = colors()
    assertEquals(2, colors.size)
    for (color in colors) { assertEquals(0.5, color.share, 0.02); assertTrue(color.instrument.isNotEmpty()) }
    assertEquals(setOf(true, false), colors.map { it.red > it.blue }.toSet())
    assertTrue(colors[0].instrument != colors[1].instrument)
  }

  @Test fun aFrameIsAPictureToo() = played("colour", first = { setFrame(ByteBuffer.allocateDirect(halves.size).put(ByteArray(halves.size) { if (it % 4 == 1 || it % 4 == 3) -26 else 10 }), side, side, 0.0) }) {
    assertTrue(colors().single().let { it.green > it.red })
    assertFailsWith<IllegalArgumentException> { setFrame(ByteBuffer.allocateDirect(8), side, side, 1.0) }
    assertFailsWith<IllegalArgumentException> { setFrame(ByteBuffer.allocate(halves.size), side, side, 1.0) }
  }

  @Test fun onlyAScoreHasAPlayhead() {
    played("points") { assertNull(playhead) }
    played("score") { assertTrue(assertNotNull(playhead) in 0.0..1.0) }
  }

  @Test fun onlyALandscapeHasLoops() {
    played("points") { assertEquals(0, loop(0).size) }
    played("landscape") { val loop = loop(0); assertEquals(256, loop.size); assertTrue(loop.all { it in 0f..1f }) }
  }

  @Test fun theSequencerTellsItsStep() {
    val on = Parameter.named("isDroneSequencerEnabled")
    played("points") { assertNull(step) }
    played("points", first = { this[on] = 1.0 }) { assertTrue(assertNotNull(step) in 0..15) }
  }
}
