package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import android.graphics.Color
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

/** The film's own file, by the encoders of the device: black and silent for a second, then white with a tone. Both have to begin together. */
@RunWith(AndroidJUnit4::class)
class FilmFileTest {
  @Test fun soundAndPictureBeginTogether() {
    val file = File(InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir(null), "together.mp4") // kept: emulator.sh takes it, for other players to judge
    val began = System.nanoTime()
    val rate = 48_000
    val block = rate / 30
    val film = FilmFile(file, rate, 1080, 1920, 12_000_000)
    val picture = Bitmap.createBitmap(1080, 1920, Bitmap.Config.ARGB_8888)
    for (nth in 0..<60) {
      film.hear(FloatArray(block * 2) { val at = nth * block + it / 2; if (at < rate) 0f else (0.5 * sin(2 * PI * 1000 * at / rate)).toFloat() }, block)
      picture.eraseColor(if (nth < 30) Color.BLACK else Color.rgb(230, 40, 40))
      film.show(picture, nth / 30.0)
    }
    film.close()
    println("2 s of film made in ${(System.nanoTime() - began) / 1_000_000} ms")

    val (frames, times) = track(file, "video/") { read -> generateSequence { read.sampleTime.takeIf { it >= 0 }?.also { read.advance() } }.toList().let { it.size to it } }
    assertEquals(60, frames)
    assertTrue("$times", times.withIndex().all { (nth, at) -> abs(at - nth * 1_000_000L / 30) < 1_000 })
    val look = MediaMetadataRetriever().apply { setDataSource(file.path) }
    fun color(at: Double) = look.getFrameAtTime((at * 1e6).toLong(), MediaMetadataRetriever.OPTION_CLOSEST)!!.also { assertEquals(1080 to 1920, it.width to it.height) }.getPixel(540, 900)
    assertTrue(Color.red(color(29 / 30.0)) < 30)
    val red = color(1.0)
    println("the red of 230, 40, 40 came back as ${Color.red(red)}, ${Color.green(red)}, ${Color.blue(red)}")
    assertTrue(abs(Color.red(red) - 230) < 12 && abs(Color.green(red) - 40) < 12 && abs(Color.blue(red) - 40) < 12)
    look.release()

    val (heard, long) = sound(file)
    println("the tone begins at $heard s and the picture at 1 s; the sound is $long s long")
    assertEquals(1.0, heard, 0.01)
    assertEquals(2.0, long, 0.03)
  }

  private fun <T> track(file: File, kind: String, ask: (MediaExtractor) -> T): T {
    val read = MediaExtractor().apply { setDataSource(file.path) }
    try {
      read.selectTrack((0..<read.trackCount).first { read.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith(kind) })
      return ask(read)
    } finally { read.release() }
  }

  /** The second at which the first loud sample is heard, and how long the sound is. */
  private fun sound(file: File): Pair<Double, Double> = track(file, "audio/") { read ->
    val format = read.getTrackFormat(read.sampleTrackIndex)
    val codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
    codec.configure(format, null, null, 0)
    codec.start()
    val info = MediaCodec.BufferInfo()
    var heard = -1.0
    var end = 0.0
    var isFed = false
    while (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM == 0) {
      if (!isFed) codec.dequeueInputBuffer(10_000).takeIf { it >= 0 }?.let { at ->
        val count = read.readSampleData(codec.getInputBuffer(at)!!, 0)
        isFed = count < 0
        codec.queueInputBuffer(at, 0, maxOf(count, 0), maxOf(read.sampleTime, 0), if (isFed) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
        read.advance()
      }
      val at = codec.dequeueOutputBuffer(info, 10_000)
      if (at < 0) continue
      val samples = codec.getOutputBuffer(at)!!.order(ByteOrder.nativeOrder()).asShortBuffer()
      val count = info.size / 4
      for (k in 0..<count) if (heard < 0 && abs(samples.get(k * 2).toInt()) > 3_000) heard = info.presentationTimeUs / 1e6 + k / 48_000.0
      if (count > 0) end = info.presentationTimeUs / 1e6 + count / 48_000.0
      codec.releaseOutputBuffer(at, false)
    }
    codec.release()
    heard to end
  }
}
