package org.omnibrains.chromesthesia.kit

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.sin
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class MovieFilmTest {
  /** A file of 3 s with 25 frames a second, a key frame each second, as phones make them. */
  private class File : FrameSource<Int> {
    var nth = 0
    var shown = -1
    var open = 0
    var reads = 0
    override fun seek(place: Double) { nth = floor(place).toInt() * 25 }
    override fun next(): Pair<Int, Double>? = if (nth >= 75) null else { open++; reads++; (nth to nth / 25.0).also { nth++ } }
    override fun show(frame: Int) { shown = frame; open-- }
    override fun drop(frame: Int) { open-- }
  }

  @Test fun eachMomentHasItsFrame() {
    val file = File()
    val frames = FilmFrames(MovieLoop(0.0, 3.0), file)
    var changes = 0
    for (nth in 0..<240) { // 8 s of film, 30 pictures a second
      if (frames.show(nth / 30.0)) changes++
      assertEquals(floor(nth / 30.0 % 3 * 25 + 0.06).toInt(), file.shown, "picture $nth")
      assertTrue(file.open <= 1, "${file.open} frames are held")
    }
    assertEquals(200, changes) // each frame once a round
    assertTrue(file.reads <= 203, "${file.reads}")
  }
  @Test fun aLoopFromTheMiddleOfAFile() {
    val file = File()
    val frames = FilmFrames(MovieLoop(1.5, 2.1), file)
    for (nth in 0..<60) {
      frames.show(nth / 30.0)
      assertEquals(floor((1.5 + nth % 18 / 30.0) * 25 + 0.06).toInt(), file.shown, "picture $nth")
    }
    frames.show(0.1) // drawn again, from further back
    assertEquals(40, file.shown)
  }

  /** Its sample k is k / 1000, and it comes in pieces of 100 that begin where a decoder likes. */
  private class Tape(val long: Int, val begins: Int = 0) : SoundSource {
    override val rate = 1_000.0
    override val left = FloatArray(100)
    override val right = FloatArray(100)
    override var count = 0
    override var at = 0.0
    var nth = 0
    override fun seek(place: Double) { nth = maxOf(0, (place * 1_000).toInt() / 100 * 100 - 100) }
    override fun next(): Boolean {
      if (nth >= long) return false
      count = minOf(100, long - nth)
      at = (begins + nth) / 1_000.0
      for (k in 0..<count) { left[k] = (begins + nth + k) / 1_000f; right[k] = -left[k] }
      nth += count
      return true
    }
  }
  private fun read(tape: Tape, loop: MovieLoop, count: Int, by: Int): FloatArray {
    val sound = FilmSound(loop, tape)
    val left = FloatArray(by)
    val right = FloatArray(by)
    val all = FloatArray(count)
    for (from in 0..<count step by) {
      sound.read(from..<from + by, left, right)
      left.copyInto(all, from)
      assertTrue((0..<by).all { left[it] == -right[it] })
    }
    return all
  }

  @Test fun theSoundOfALoopRoundAfterRound() {
    val all = read(Tape(3_000), MovieLoop(0.55, 1.25), 2_100, by = 70)
    for (k in all.indices) if (k % 700 in 3..696) assertEquals((550 + k % 700) / 1_000f, all[k], 1e-6f, "sample $k")
    assertEquals(0f, all[700], "the seam")
  }
  @Test fun aSoundThatBeginsLaterAndEndsSooner() {
    val all = read(Tape(500, begins = 200), MovieLoop(0.0, 1.0), 2_000, by = 50)
    for (k in all.indices) assertEquals(if (k % 1_000 in 200..<700) k % 1_000 / 1_000f else 0f, all[k], 1e-6f, "sample $k")
  }

  /** The tone at second 1 of the file is in the film at 1 and at 4, not later by what the engine holds back. */
  @Test fun itComesWithItsPicture() = Engine(48_000.0).use { engine ->
    engine[Parameter.named("isSynthMatrixEnabled")] = 0.0
    engine[Parameter.named("volume")] = 1.0
    engine.setInput(1.0, throughEffects = false)
    val tape = object : SoundSource {
      override val rate = 44_100.0
      override val left = FloatArray(1_024)
      override val right = left
      override val count = 1_024
      override var at = 0.0
      var nth = 0
      override fun seek(place: Double) { nth = (place * rate).toInt() / count * count }
      override fun next(): Boolean {
        if (nth >= 3 * rate) return false
        at = nth / rate
        for (k in 0..<count) left[k] = if (nth + k < rate) 0f else (0.25 * sin(2 * PI * 1000 * (nth + k) / rate)).toFloat()
        nth += count
        return true
      }
    }
    engine.setPlaying(true)
    val out = FloatArray(1_600)
    val heard = mutableListOf<Float>()
    FilmInput(engine, MovieLoop(0.0, 3.0), tape).use { input -> for (nth in 0..<180) { input.give(nth / 30.0, 1 / 30.0); engine.render(out, out.copyOf()); heard += out.toList() } }
    for (begins in listOf(1.0, 4.0)) {
      val from = ((begins - 0.5) * 48_000).toInt()
      val at = (from + heard.subList(from, heard.size).indexOfFirst { abs(it) > 0.05f }) / 48_000.0
      println("a film's sound that belongs to $begins s begins at $at s")
      assertEquals(begins, at, 0.002)
    }
  }
}
