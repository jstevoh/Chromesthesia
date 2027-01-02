package org.omnibrains.chromesthesia

import android.media.MediaExtractor
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.EngineInput
import org.omnibrains.chromesthesia.kit.MovieLoop
import kotlin.concurrent.thread
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.min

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
  /** Seconds a sample needs from the engine's input to the ear: through the master bus, and on through the phone. */
  @Volatile var way = 0.0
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
  /** Where in the video the next piece begins. */
  private var next = 0.0
  /** To there the round is read, and the next one can begin. */
  private var isRound = false
  private var isFresh = true
  /** The jump it last went along with; -1 to start again from where the picture is. */
  private var seen = -1

  private fun seconds() = System.nanoTime() / 1e9
  private fun now(loop: MovieLoop): Double? = clock?.let { it.place + seconds() - it.at }?.let { if (it >= loop.to) it - loop.length else it }

  private fun measure() { way = engine.busDelay + (output.start?.let { it + output.played - seconds() } ?: 0.0).coerceIn(0.0, 1.0) }
  /** So long before a piece's end is seen it is read: what the loop asks for, and the way on top, or with headphones by radio every piece came too late. */
  private fun lead(loop: MovieLoop) = min(loop.lead + way, loop.length * 0.4)

  private fun read(track: SoundTrack) {
    fun goTo(place: Double) {
      track.seek(place)
      next = place
      isFresh = true
      isRound = false
    }
    while (!hasEnded()) {
      val loop = loop
      val now = now(loop)
      if (now == null) { Thread.sleep(5); continue }
      val ahead = loop.until(next, now)
      if (seen != jumps) { seen = jumps; measure(); goTo(now); restarts++; continue }
      if (ahead < -LATE) { goTo(now + LATE / 2); restarts++; continue } // this phone could not keep up
      if (ahead > lead(loop)) { Thread.sleep(5); continue }
      if (isRound) goTo(loop.from)
      if (track.next(wait = 5_000)) give(track, loop)
      // The sound may end sooner than the picture. The rest of the round is silent.
      if (track.isAtEnd) { next = loop.to; isRound = true }
    }
  }
  /** What lies in the loop of the piece that was read. */
  private fun give(piece: SoundTrack, loop: MovieLoop) {
    val rate = piece.rate
    val first = if (isFresh) ceil((next - piece.at) * rate - 0.001).toInt().coerceIn(0, piece.count) else 0
    val last = floor((loop.to - piece.at) * rate + 0.001).toInt().coerceIn(first, piece.count)
    if (last < piece.count) isRound = true
    if (last > first) {
      val end = piece.at + last / rate
      if (first > 0) { piece.left.copyInto(piece.left, 0, first, last); piece.right.copyInto(piece.right, 0, first, last) }
      val now = now(loop) ?: run { seen = -1; return } // it was stopped this moment
      // It has to leave the engine sooner than it is heard, by the way from there to the ear.
      measure()
      input?.write(piece.left, piece.right, last - first, loop.until(end, now) - way, isFresh || abs(piece.at + first / rate - next) > 0.002)
      pieces++
      isFresh = false
      next = end
    }
    if (isRound) next = loop.to
  }

  // Last, or it would begin before the rest of this is there.
  private val thread: Thread = thread(name = "a video's sound") {
    try {
      SoundTrack(open).use { track ->
        val made = engine.input(track.rate)
        input = made
        synchronized(this) { if (!isOver) engine.plug(made) }
        read(track)
      }
    } catch (e: Exception) {
      if (!hasEnded()) fail()
    } finally { input?.close() }
  }

  private companion object {
    /** Seconds behind the picture after which it starts again from there. */
    const val LATE = 0.2
  }
}
