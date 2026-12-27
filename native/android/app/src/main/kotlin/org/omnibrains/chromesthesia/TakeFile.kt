package org.omnibrains.chromesthesia

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.graphics.Bitmap
import org.omnibrains.chromesthesia.kit.FilmPlan
import org.omnibrains.chromesthesia.kit.Wav
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** A file being made: sound alone, or a film with the sound in it. Made, used and closed on one thread. */
internal sealed interface TakeFile {
  /** The next of the sound, left and right in turn. */
  fun hear(sound: FloatArray, count: Int)
  /** Whatever happens, call it once: it gives everything back. */
  fun close()
}

internal class SoundFile(file: File, rate: Int) : TakeFile {
  private val wav = Wav(file, rate)
  override fun hear(sound: FloatArray, count: Int) = wav.add(sound, count)
  override fun close() = wav.close()
}

/** An MP4 video: H.264 and AAC, by the phone's own encoders. Waits for them, so that an export goes as fast as they do. */
internal class FilmFile(file: File, private val rate: Int, width: Int, height: Int, pictureRate: Int) : TakeFile {
  /** One of the two encoders, and its track once the encoder has said what it makes. */
  private class Maker(val codec: MediaCodec) {
    var track = -1
    var isOver = false
    /** What came before the file could begin, which is when both have said it. */
    val early = ArrayDeque<Pair<ByteBuffer, MediaCodec.BufferInfo>>()
  }

  private val muxer = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
  private val makers = ArrayList<Maker>()
  private lateinit var pictures: Maker
  private lateinit var sound: Maker
  private var glass: FilmGlass? = null
  private val info = MediaCodec.BufferInfo()
  private var isMuxing = false
  private var samples = 0L
  /** Packets of sound the encoder has given, each of `PACKET` samples. */
  private var packets = 0L
  private var last: Double? = null
  private var shown: Bitmap? = null
  /** Pictures in it, for the tests. */
  var count = 0
    private set

  init {
    try {
      pictures = maker(MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
        setInteger(MediaFormat.KEY_BIT_RATE, pictureRate)
        setInteger(MediaFormat.KEY_FRAME_RATE, FilmPlan.FRAMES_PER_SECOND)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
        setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709)
        setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED)
        setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO)
      })
      glass = FilmGlass(pictures.codec.createInputSurface(), width, height)
      sound = maker(MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, rate, 2).apply {
        setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
        setInteger(MediaFormat.KEY_BIT_RATE, FilmPlan.SOUND_RATE)
      })
      for (one in makers) one.codec.start()
    } catch (e: Exception) {
      release()
      file.delete()
      throw IOException("This phone can’t make such a video.", e)
    }
  }
  /** Android's own encoder for sound, whose delay is known, or else the phone's. */
  private fun encoder(kind: String) = if (kind != MediaFormat.MIMETYPE_AUDIO_AAC) MediaCodec.createEncoderByType(kind) else
    try { MediaCodec.createByCodecName("c2.android.aac.encoder") } catch (_: Exception) { MediaCodec.createEncoderByType(kind) }
  private fun maker(format: MediaFormat) = Maker(encoder(format.getString(MediaFormat.KEY_MIME)!!)).also {
    makers += it
    it.codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
  }

  override fun hear(sound: FloatArray, count: Int) {
    var done = 0
    while (done < count) {
      val at = place()
      val to = this.sound.codec.getInputBuffer(at)!!.order(ByteOrder.nativeOrder()).asShortBuffer()
      val now = minOf(count - done, to.capacity() / 2)
      for (nth in done * 2..<(done + now) * 2) {
        // It begins in the middle of a sound, and its first packet is played without the one before: up from nothing, over that packet.
        val up = ((samples + nth / 2 - done) / PACKET.toFloat()).coerceAtMost(1f)
        to.put((sound[nth].coerceIn(-1f, 1f) * up * 32_767).toInt().toShort())
      }
      this.sound.codec.queueInputBuffer(at, 0, now * 4, samples * 1_000_000 / rate, 0)
      samples += now
      done += now
    }
    pass()
  }
  /** Room for more sound, once the encoder has some. */
  private fun place(): Int {
    val asked = System.nanoTime()
    while (true) {
      val at = sound.codec.dequeueInputBuffer(10_000)
      if (at >= 0) return at
      pass()
      if (System.nanoTime() - asked > PATIENCE) throw IOException("The phone’s encoder has stopped.")
    }
  }

  /** The film's picture from this second on. The first is there from the very start, or a film would begin black. Two at one time stop some encoders. */
  fun show(picture: Bitmap, seconds: Double) {
    if (last?.let { seconds - it < 0.001 } == true) return
    glass!!.show(picture, if (last == null) 0.0 else seconds)
    last = if (last == null) 0.0 else seconds
    shown = picture
    count++
    pass()
  }

  /** Takes what the encoders have made. */
  private fun pass(until: Boolean = false) { for (one in makers) take(one, until) }
  private fun take(one: Maker, toTheEnd: Boolean) {
    var asked = System.nanoTime()
    while (!one.isOver) {
      val at = one.codec.dequeueOutputBuffer(info, if (toTheEnd) 10_000 else 0)
      if (at == MediaCodec.INFO_TRY_AGAIN_LATER) {
        if (!toTheEnd) return
        if (System.nanoTime() - asked > PATIENCE) throw IOException("The phone’s encoder has stopped.")
      } else if (at == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
        one.track = muxer.addTrack(one.codec.outputFormat)
        if (makers.all { it.track >= 0 }) {
          muxer.start()
          isMuxing = true
          for (each in makers) while (each.early.isNotEmpty()) each.early.removeFirst().let { (bytes, info) -> muxer.writeSampleData(each.track, bytes, info) }
        }
      } else if (at >= 0) {
        asked = System.nanoTime()
        // The encoder's own description of itself, which the track has already.
        if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0 && info.size > 0) {
          val bytes = one.codec.getOutputBuffer(at)!!.apply { position(info.offset); limit(info.offset + info.size) }
          if (one === sound && !timed()) Unit
          else if (isMuxing) muxer.writeSampleData(one.track, bytes, info)
          else one.early += ByteBuffer.allocateDirect(info.size).put(bytes).apply { flip() } to MediaCodec.BufferInfo().also { it.set(0, info.size, info.presentationTimeUs, info.flags) }
        }
        one.codec.releaseOutputBuffer(at, false)
        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) one.isOver = true
      }
    }
  }

  /**
   * Gives the packet of sound in `info` its place in the film; false for one that is not in it. AAC begins with two packets from before the
   * sound, and Android writes nothing in the file that says so: a tone at 1.000 s was heard at 1.043 s in ffmpeg and at 1.061 s on Android, whose
   * encoder also gives a packet the time of the block it was fed with, not its own.
   */
  private fun timed(): Boolean {
    val at = packets++ * PACKET - PRIMING
    info.presentationTimeUs = at * 1_000_000 / rate
    return at in 0..<samples
  }

  override fun close() {
    try {
      // The last picture stays until the sound ends.
      val end = samples.toDouble() / rate - 1.0 / FilmPlan.FRAMES_PER_SECOND
      shown?.let { if (end - last!! > 0.001) show(it, end) }
      if (samples > 0 && count > 0) {
        pictures.codec.signalEndOfInputStream()
        sound.codec.queueInputBuffer(place(), 0, 0, samples * 1_000_000 / rate, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
        pass(until = true)
        muxer.stop()
      }
    } finally {
      release()
    }
  }
  private fun release() {
    glass?.close()
    for (one in makers) one.codec.release()
    muxer.release()
  }

  private companion object {
    const val PATIENCE = 10_000_000_000L
    /** Samples in a packet of AAC. */
    const val PACKET = 1024L
    /** Samples that Android's encoder gives before the first that it was given. */
    const val PRIMING = 2 * PACKET
  }
}
