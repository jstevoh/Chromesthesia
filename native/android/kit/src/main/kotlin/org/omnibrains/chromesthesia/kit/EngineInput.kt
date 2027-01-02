package org.omnibrains.chromesthesia.kit

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.min

/** A sound that is handed to the engine in pieces, ahead of time, from any one thread. The engine lets go of it by itself, so it may be closed while it plays. */
class EngineInput internal constructor(private var core: Long) : AutoCloseable {
  internal val open: Long get() = core.also { check(it != 0L) { "this input is closed" } }

  /** The next samples. The last of them is to leave the engine in `ahead` seconds. `isFresh` says that they don't follow the ones before, as when a video goes round. */
  fun write(left: FloatArray, right: FloatArray, frames: Int, ahead: Double, isFresh: Boolean) {
    require(frames in 0..minOf(left.size, right.size)) { "$frames samples of ${left.size} and ${right.size}" }
    Core.writeInput(open, left, right, frames, ahead, isFresh)
  }
  override fun close() { if (core != 0L) Core.releaseInput(core); core = 0 }
}

/** The part of a video that goes round, in seconds. */
data class MovieLoop(val from: Double, val to: Double) {
  val length get() = to - from
  /** How far ahead of the picture its sound is made ready. */
  val lead get() = min(0.3, length * 0.4)

  /** Seconds until a video that is at `now` gets to `place`, less than 0 when it was there already. Going round, the nearer of the two ways counts. */
  fun until(place: Double, now: Double): Double {
    val way = place - now
    return if (abs(way) <= length / 2 || abs(way) > length) way else if (way < 0) way + length else way - length
  }

  /** It begins at `place` of a video this long, or a little before the end. */
  fun startingAt(place: Double, length: Double) = MovieLoop(min(place, (length - SHORTEST).coerceAtLeast(0.0)), to.coerceAtLeast(min(length, place + SHORTEST)))
  fun endingAt(place: Double, length: Double) = MovieLoop(from.coerceAtMost((place - SHORTEST).coerceAtLeast(0.0)), place.coerceAtLeast(min(length, SHORTEST)))

  companion object {
    const val SHORTEST = 0.25
  }
}

/** The samples of a decoder, `channels` woven together, as left and right, mixed as a browser does. Returns how many there were. Reads from the buffer's place to its limit and leaves both. */
fun unweave(from: ByteBuffer, isFloat: Boolean, channels: Int, left: FloatArray, right: FloatArray): Int {
  val bytes = from.slice().order(ByteOrder.nativeOrder())
  val size = if (isFloat) 4 else 2
  val count = min(bytes.remaining() / (size * channels), left.size)
  val all = FloatArray(count * channels)
  if (isFloat) bytes.asFloatBuffer().get(all) else bytes.asShortBuffer().let { shorts -> for (k in all.indices) all[k] = shorts.get(k) / 32768f }
  for (k in 0..<count) {
    val at = k * channels
    left[k] = all[at]
    right[k] = all[at + if (channels > 1) 1 else 0]
    if (channels == 6) { // left, right, middle, bass, and the two behind
      left[k] += 0.7071f * (all[at + 2] + all[at + 4])
      right[k] += 0.7071f * (all[at + 2] + all[at + 5])
    }
  }
  return count
}
