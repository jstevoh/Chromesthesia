package org.omnibrains.chromesthesia

import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.EngineInput
import org.omnibrains.chromesthesia.kit.MovieLoop
import org.omnibrains.chromesthesia.kit.unweave
import kotlin.concurrent.thread
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor

/**
 * A video's own sound for the engine, which plays it with the rest: through the master bus, the limiter and, when asked, the
 * scanner's effects, and so into recordings too. Android's player lets nobody at what it plays, so the player is mute and the
 * sound is read from the file a second time, a little ahead of where the picture is. VideoSound.swift does it from inside the player.
 */
internal class VideoSound(
  private val engine: Engine, private val output: Output, loop: MovieLoop,
  /** Tells the extractor what to read. On the sound's own thread. */
  private val open: (MediaExtractor) -> Unit,
  /** It can't be read this way, and the player has to play it. On that thread too. */
  private val fail: () -> Unit,
) {
  /** Where the picture is, at a second of System.nanoTime; it moves on from there. */
  data class Clock(val place: Double, val at: Double)
  /** Null while it stands still. */
  @Volatile var clock: Clock? = null
  @Volatile var loop = loop
    set(next) { field = next; jump() }
  @Volatile private var jumps = 0
  private var isOver = false

  // How it went, for the test.
  @Volatile var pieces = 0
    private set
  @Volatile var restarts = 0
    private set

  /** The picture went somewhere else. */
  fun jump() { jumps++ }
  /** After this nothing is plugged in, so a late start can't cover the next one. */
  fun end() {
    synchronized(this) { isOver = true; engine.plug(null) }
    thread.interrupt()
    thread.join(1_000)
  }
  private fun hasEnded() = synchronized(this) { isOver }

  // The thread's own.
  private var input: EngineInput? = null
  private var rate = 0.0
  private var channels = 0
  private var isFloat = false
  private var left = FloatArray(0)
  private var right = FloatArray(0)
  /** Where in the video the next piece begins. */
  private var next = 0.0
  /** To there the round is read, and the next one can begin. */
  private var isRound = false
  private var isFresh = true
  private var isFed = false
  /** The jump it last went along with; -1 to start again from where the picture is. */
  private var seen = -1

  private fun seconds() = System.nanoTime() / 1e9
  private fun now(loop: MovieLoop): Double? = clock?.let { it.place + seconds() - it.at }?.let { if (it >= loop.to) it - loop.length else it }

  private fun read(file: MediaExtractor, codec: MediaCodec) {
    val info = MediaCodec.BufferInfo()
    fun goTo(place: Double) {
      // Some sooner: a decoder's first samples after a jump are not yet right.
      file.seekTo(((place - 0.1).coerceAtLeast(0.0) * 1e6).toLong(), MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      codec.flush()
      next = place
      isFresh = true
      isFed = false
      isRound = false
    }
    while (!hasEnded()) {
      val loop = loop
      val now = now(loop)
      if (now == null) { Thread.sleep(5); continue }
      val ahead = loop.until(next, now)
      if (seen != jumps) { seen = jumps; goTo(now); restarts++; continue }
      if (ahead < -LATE) { goTo(now + LATE / 2); restarts++; continue } // this phone could not keep up
      if (ahead > loop.lead) { Thread.sleep(5); continue }
      if (isRound) goTo(loop.from)

      if (!isFed) codec.dequeueInputBuffer(0).takeIf { it >= 0 }?.let { at ->
        val count = file.readSampleData(codec.getInputBuffer(at)!!, 0)
        isFed = count < 0
        codec.queueInputBuffer(at, 0, maxOf(count, 0), maxOf(file.sampleTime, 0), if (isFed) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
        file.advance()
      }
      val at = codec.dequeueOutputBuffer(info, 5_000)
      if (at < 0) continue
      if (info.size > 0) {
        if (input == null) start(codec.outputFormat)
        give(codec.getOutputBuffer(at)!!.apply { position(info.offset); limit(info.offset + info.size) }, info.presentationTimeUs / 1e6, loop)
      }
      codec.releaseOutputBuffer(at, false)
      // The sound may end sooner than the picture. The rest of the round is silent.
      if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) { next = loop.to; isRound = true }
    }
  }
  private fun start(format: MediaFormat) {
    rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE).toDouble()
    channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    isFloat = format.getInteger(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT) == AudioFormat.ENCODING_PCM_FLOAT
    val made = engine.input(rate)
    input = made
    synchronized(this) { if (!isOver) engine.plug(made) }
  }
  /** What lies in the loop of the samples that begin at second `from`. */
  private fun give(samples: java.nio.ByteBuffer, from: Double, loop: MovieLoop) {
    val room = samples.remaining() / (2 * channels)
    if (left.size < room) { left = FloatArray(room); right = FloatArray(room) }
    val count = unweave(samples, isFloat, channels, left, right)
    val first = if (isFresh) ceil((next - from) * rate - 0.001).toInt().coerceIn(0, count) else 0
    val last = floor((loop.to - from) * rate + 0.001).toInt().coerceIn(first, count)
    if (last < count) isRound = true
    if (last > first) {
      val end = from + last / rate
      if (first > 0) { left.copyInto(left, 0, first, last); right.copyInto(right, 0, first, last) }
      val now = now(loop) ?: run { seen = -1; return } // it was stopped this moment
      // It has to leave the engine sooner than it is heard, by the way from there to the ear.
      val way = output.start?.let { it + output.played - seconds() } ?: 0.0
      input?.write(left, right, last - first, loop.until(end, now) - way, isFresh || abs(from + first / rate - next) > 0.002)
      pieces++
      isFresh = false
      next = end
    }
    if (isRound) next = loop.to
  }

  // Last, or it would begin before the rest of this is there.
  private val thread: Thread = thread(name = "a video's sound") {
    val file = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      open(file)
      val track = (0..<file.trackCount).first { file.getTrackFormat(it).getString(MediaFormat.KEY_MIME).orEmpty().startsWith("audio/") }
      file.selectTrack(track)
      val format = file.getTrackFormat(track)
      codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
      codec.configure(format, null, null, 0)
      codec.start()
      read(file, codec)
    } catch (e: Exception) {
      if (!hasEnded()) fail()
    } finally {
      runCatching { codec?.release() }
      file.release()
      input?.close()
    }
  }

  private companion object {
    /** Seconds behind the picture after which it starts again from there. */
    const val LATE = 0.2
  }
}
