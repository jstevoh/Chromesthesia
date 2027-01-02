package org.omnibrains.chromesthesia.kit

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class MidiStreamTest {
  private fun heard(vararg parts: List<Int>): List<List<Int>> {
    val all = mutableListOf<List<Int>>()
    val stream = MidiStream { status, a, b -> all += listOf(status, a, b) }
    for (part in parts) stream.take(byteArrayOf(9) + part.map { it.toByte() } + byteArrayOf(9), 1, part.size)
    return all
  }
  @Test fun oneAfterAnother() = assertEquals(listOf(listOf(0x90, 60, 100), listOf(0xB3, 7, 64)), heard(listOf(0x90, 60, 100, 0xB3, 7, 64)))
  @Test fun halfAndHalf() = assertEquals(listOf(listOf(0x90, 60, 100)), heard(listOf(0x90), listOf(60), listOf(100)))
  @Test fun withoutSayingItAgain() = assertEquals(listOf(listOf(0x90, 60, 100), listOf(0x90, 60, 0)), heard(listOf(0x90, 60, 100, 60, 0)))
  @Test fun aClockInTheMiddle() = assertEquals(listOf(listOf(0xF8, 0, 0), listOf(0x90, 60, 100)), heard(listOf(0x90, 60, 0xF8, 100)))
  @Test fun aDevicesOwnWordsAreLeftOut() = assertEquals(listOf(listOf(0x80, 1, 2)), heard(listOf(0x90, 60), listOf(0xF0, 1, 2, 3, 0xF7, 5, 6, 0x80, 1, 2)))
  @Test fun oneOfTwoBytes() = assertEquals(listOf(listOf(0xC1, 5, 0), listOf(0xD1, 9, 0)), heard(listOf(0xC1, 5, 0xD1, 9)))

  @Test fun aPlaceInTheSong() = assertEquals(listOf(listOf(0xF2, 4, 1), listOf(0xFB, 0, 0)), heard(listOf(0xF2, 4, 1, 0xFB, 7, 7)))

  @Test fun theEnginePlaysItsNotes() = Engine(48_000.0).use { engine ->
    engine.setPicture(ByteArray(16 * 16 * 4) { -30 }, 16, 16)
    engine.sendMidi(Engine.MidiMode.ONE, 3)
    engine.setPlaying(true)
    val left = FloatArray(480)
    repeat(50) { engine.render(left, left.copyOf()) }
    val notes = engine.takeMidi()
    assertTrue(notes.any { it.status == 0x93 && it.b > 0 }, "$notes")
    engine.sendMidi(Engine.MidiMode.OFF, 3)
    repeat(5) { engine.render(left, left.copyOf()) }
    val ends = engine.takeMidi().filter { it.status == 0x83 || it.b == 0 }.map { it.a }.toSet()
    assertTrue(ends.isNotEmpty())
    assertEquals(0, engine.takeMidi().size)
  }
}
