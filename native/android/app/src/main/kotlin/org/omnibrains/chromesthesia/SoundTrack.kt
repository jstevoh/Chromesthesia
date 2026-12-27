package org.omnibrains.chromesthesia

import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import org.omnibrains.chromesthesia.kit.SoundSource
import org.omnibrains.chromesthesia.kit.unweave
import java.io.IOException

/** The packets of one track of a file, on their way through Android's decoder. For one thread. */
internal class Decoding(open: (MediaExtractor) -> Unit, kind: String, prepare: (MediaCodec, MediaFormat) -> Unit = { codec, format -> codec.configure(format, null, null, 0) }) : AutoCloseable {
  private val file = MediaExtractor()
  private var codec: MediaCodec? = null
  val info = MediaCodec.BufferInfo()
  private var isFed = false
  /** Its last sample or frame has come. */
  var isAtEnd = false
    private set
  /** As the decoder gives it. Known with the first output. */
  val format: MediaFormat get() = codec!!.outputFormat

  init {
    try {
      open(file)
      val track = (0..<file.trackCount).firstOrNull { file.getTrackFormat(it).getString(MediaFormat.KEY_MIME).orEmpty().startsWith(kind) } ?: throw IOException("That video could not be read.")
      file.selectTrack(track)
      val format = file.getTrackFormat(track)
      codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!).also { prepare(it, format); it.start() }
    } catch (e: Exception) { close(); throw e }
  }

  /** From the key frame at or before that second. */
  fun seek(place: Double) {
    file.seekTo((place.coerceAtLeast(0.0) * 1e6).toLong(), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
    codec!!.flush()
    isFed = false
    isAtEnd = false
  }
  /** Gives the decoder what it takes, and returns the number of its next output, or null when none comes in so many microseconds. `info` is about it. */
  fun step(wait: Long): Int? {
    val codec = codec!!
    if (!isFed) codec.dequeueInputBuffer(0).takeIf { it >= 0 }?.let { at ->
      val count = file.readSampleData(codec.getInputBuffer(at)!!, 0)
      isFed = count < 0
      codec.queueInputBuffer(at, 0, maxOf(count, 0), maxOf(file.sampleTime, 0), if (isFed) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
      file.advance()
    }
    val at = codec.dequeueOutputBuffer(info, wait).takeIf { it >= 0 } ?: return null
    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) isAtEnd = true
    return at
  }
  fun buffer(output: Int) = codec!!.getOutputBuffer(output)!!.apply { position(info.offset); limit(info.offset + info.size) }
  fun release(output: Int, shows: Boolean = false) = codec!!.releaseOutputBuffer(output, shows)

  override fun close() {
    runCatching { codec?.release() }
    file.release()
  }
}

/** The sound of a video's file, as left and right. For one thread. */
internal class SoundTrack(open: (MediaExtractor) -> Unit) : SoundSource, AutoCloseable {
  private val decoding = Decoding(open, "audio/")
  private var channels = 0
  private var isFloat = false
  override var rate = 0.0
    private set
  override var left = FloatArray(0)
    private set
  override var right = FloatArray(0)
    private set
  override var count = 0
    private set
  override var at = 0.0
    private set
  val isAtEnd get() = decoding.isAtEnd

  init {
    // Some files say their rate wrong, so the first piece is asked.
    try { if (!next()) throw IOException("The video’s sound could not be read.") } catch (e: Exception) { close(); throw e }
  }

  /** Some sooner: a decoder's first samples after a jump are not yet right. */
  override fun seek(place: Double) = decoding.seek(place - 0.1)
  /** Waits for no more than so many microseconds, and is false when nothing came in them. */
  fun next(wait: Long): Boolean {
    val output = decoding.step(wait) ?: return false
    count = 0
    if (decoding.info.size > 0) {
      if (rate == 0.0) decoding.format.let {
        rate = it.getInteger(MediaFormat.KEY_SAMPLE_RATE).toDouble()
        channels = it.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        isFloat = it.getInteger(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT) == AudioFormat.ENCODING_PCM_FLOAT
      }
      val samples = decoding.buffer(output)
      val room = samples.remaining() / (2 * channels)
      if (left.size < room) { left = FloatArray(room); right = FloatArray(room) }
      count = unweave(samples, isFloat, channels, left, right)
      at = decoding.info.presentationTimeUs / 1e6
    }
    decoding.release(output)
    return count > 0
  }
  override fun next(): Boolean {
    while (!isAtEnd) if (next(10_000)) return true
    return false
  }
  override fun close() = decoding.close()
}
