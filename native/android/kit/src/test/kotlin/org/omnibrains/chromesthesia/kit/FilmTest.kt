package org.omnibrains.chromesthesia.kit

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.sound.sampled.AudioSystem
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** What a film and a sound file are made with. The numbers of the plans are those of FilmPlanTests.swift. */
class FilmTest {
  @Test fun aWavIsReadByOthers() {
    val file = File.createTempFile("chroma", ".wav")
    try {
      val wav = Wav(file, 48_000)
      val sound = FloatArray(9_600) { if (it % 2 == 0) (it / 2) / 4_800f else -0.5f }
      wav.add(sound)
      wav.add(floatArrayOf(2f, -2f, 9f, 9f), 1) // louder than a file can be
      // Not closed: a phone that runs out of power leaves it so.
      AudioSystem.getAudioInputStream(file).use { read ->
        assertEquals(listOf(48_000f, 24, 2), read.format.run { listOf(sampleRate, sampleSizeInBits, channels) })
        assertEquals(4_801L, read.frameLength)
        val bytes = ByteBuffer.wrap(read.readAllBytes()).order(ByteOrder.LITTLE_ENDIAN)
        fun at(frame: Int, side: Int) = ((bytes.getInt((frame * 2 + side) * 3 - 1) shr 8) / 8_388_607.0)
        assertTrue((1..<4_800).all { abs(at(it, 0) - it / 4_800.0) < 1e-6 && abs(at(it, 1) + 0.5) < 1e-6 })
        assertEquals(1.0 to -1.0, at(4_800, 0) to at(4_800, 1))
      }
      wav.close()
    } finally { file.delete() }
  }

  @Test fun plansFitTheirPlaces() {
    fun size(place: FilmPlace, in4K: Boolean = false, screen: Double = 1.0) = FilmPlan.of(place, 30, in4K, screen).run { width to height }
    assertEquals(1080 to 1920, size(FilmPlace.TIKTOK, in4K = true))
    assertEquals(3840 to 2160, size(FilmPlace.YOUTUBE, in4K = true))
    assertEquals(1080 to 1080, size(FilmPlace.SQUARE))
    assertEquals(884 to 1920, size(FilmPlace.SCREEN, screen = 402.0 / 873))
    assertEquals(1920 to 1080, size(FilmPlace.SCREEN, screen = 16.0 / 9))
    assertEquals(12_000_000, FilmPlan.of(FilmPlace.SHORTS, 30).pictureRate)
    assertTrue(FilmPlan.of(FilmPlace.YOUTUBE, 30, in4K = true).pictureRate in 35_000_000..45_000_000)
    for (place in FilmPlace.entries) for (seconds in place.lengths) {
      val plan = FilmPlan.of(place, seconds)
      if (place == FilmPlace.TIKTOK) assertTrue(plan.bytes < 287_000_000, "$seconds s take ${plan.bytes}")
      assertEquals(seconds, place.nearest(seconds))
    }
    assertEquals(180, FilmPlace.SHORTS.nearest(3600))
    assertEquals(10, FilmPlace.SHORTS.nearest(1))
    assertNull(FilmPlace.REELS.remark(180))
    assertTrue(FilmPlace.REELS.remark(300)!!.contains("3 minutes"))
  }

  @Test fun saysWhatFits() {
    val plan = FilmPlan.of(FilmPlace.YOUTUBE, 600)
    assertEquals(600, plan.fits(plan.bytes + FilmPlan.SPARE))
    assertEquals(590, plan.fits(plan.bytes + FilmPlan.SPARE - 1))
    assertEquals(0, plan.fits(FilmPlan.SPARE))
    assertEquals(0, plan.fits(0))
  }

  @Test fun aTwinPlaysTheSame() = Engine(48_000.0).use { one ->
    val picture = ByteArray(64 * 64 * 4) { (it * 7 % 251).toByte() }
    one[Parameter.named("bpm")] = 77.0
    one[Parameter.named("droneVoices.freq"), 2] = 91.5
    one.twin(mapOf(Engine.Axis.X to "w * 0.25")).use { two ->
      for (p in Parameter.all) for (place in 0..<p.count) assertEquals(one[p, place], two[p, place], "${p.key} $place")
      two.setPicture(picture, 64, 64)
      two.setPlaying(true)
      val left = FloatArray(4_800)
      two.render(left, FloatArray(4_800))
      val points = FloatArray(Parameter.POINTS * 4).also(two::read)
      assertEquals(0.25f, points[0], 1e-6f, "its own path")
      one.read(points)
      assertEquals(0, one.read(points), "the first one is not played by it")
    }
  }

  @Test fun fadesToNothing() {
    val sound = FloatArray(200) { 1f }
    fade(sound, 80, 40)
    assertEquals(listOf(1f, 0f, 0f, 1f), listOf(sound[79], sound[158], sound[159], sound[160]))
    assertTrue((41..79).all { sound[it * 2] < sound[it * 2 - 2] })
  }
}
