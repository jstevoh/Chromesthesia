package org.omnibrains.chromesthesia.kit

import kotlin.math.PI
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.roundToInt

// A video for a film that is made without playing it: which frame and which sound belong to a moment of the film, round and
// round in the video's loop. The film begins where the loop does. What reads the file is the app's. After MovieScene.swift.

/** The frames of a file, one after the other from where it was told to begin or a little sooner. */
interface FrameSource<F : Any> {
  fun seek(place: Double)
  /** The next one and its second in the file, or null after the last. It is let go of by `show` or `drop`. */
  fun next(): Pair<F, Double>?
  fun show(frame: F)
  fun drop(frame: F)
}

/** Shows the frame that belongs to each moment of the film. Asked for later and later moments, it reads each frame of the file once a round. */
class FilmFrames<F : Any>(private val loop: MovieLoop, private val source: FrameSource<F>) {
  private var round = -1
  private var last = 0.0
  private var coming: Pair<F, Double>? = null

  /** True when it is another frame than the last time. */
  fun show(seconds: Double): Boolean {
    val round = floor(seconds / loop.length + 1e-9).toInt()
    val place = loop.from + maxOf(0.0, seconds - round * loop.length)
    val isFresh = round != this.round || seconds < last
    if (isFresh) {
      coming?.let { source.drop(it.first) }
      source.seek(place)
      coming = source.next()
      this.round = round
    }
    last = seconds
    var due: F? = null
    while (true) {
      // A film's picture may fall a hair before the frame of the same moment.
      val next = coming?.takeIf { it.second <= place + 0.002 || (isFresh && due == null) } ?: break
      due?.let(source::drop)
      due = next.first
      coming = source.next()
    }
    due?.let(source::show)
    return due != null
  }
}

/** The sound of a file, piece by piece from where it was told to begin or a little sooner. */
interface SoundSource {
  /** Samples a second. */
  val rate: Double
  fun seek(place: Double)
  /** Reads the next piece, and is false after the last. */
  fun next(): Boolean
  /** The piece: `count` samples from second `at` of the file on. */
  val left: FloatArray
  val right: FloatArray
  val count: Int
  val at: Double
}

/** The sound of the film, onward and without a hole. The ends of the loop are rounded off for 3 ms, so that its seam doesn't click. */
class FilmSound(private val loop: MovieLoop, private val source: SoundSource) {
  private val rate = source.rate
  private var round = -1
  private var next = 0
  /** What was read and not asked for yet, from sample `from` of the round on. */
  private var left = FloatArray(1 shl 16)
  private var right = FloatArray(1 shl 16)
  private var from = 0
  private var held = 0
  private var isAtEnd = false

  private fun start(round: Int) = (round * loop.length * rate).roundToInt()

  /** Samples `range` of the film. */
  fun read(range: IntRange, toLeft: FloatArray, toRight: FloatArray) {
    val end = range.last + 1
    toLeft.fill(0f, 0, end - range.first)
    toRight.fill(0f, 0, end - range.first)
    var at = range.first
    while (at < end) {
      var round = (at / rate / loop.length).toInt()
      while (start(round + 1) <= at) round++
      while (start(round) > at) round--
      val begins = start(round)
      val long = start(round + 1) - begins
      val to = minOf(end, begins + long)
      if (round != this.round || at != next) {
        source.seek(loop.from + (at - begins) / rate)
        from = at - begins
        held = 0
        isAtEnd = false
        this.round = round
      }
      fill(to - begins)
      for (k in at..<to) {
        val place = k - begins
        val nth = place - from
        if (nth !in 0..<held) continue // the sound begins later than the picture, or ends sooner
        val edge = minOf(place, long - 1 - place) / (0.003 * rate)
        val gain = if (edge >= 1) 1f else (0.5 - 0.5 * cos(PI * edge)).toFloat()
        toLeft[k - range.first] = left[nth] * gain
        toRight[k - range.first] = right[nth] * gain
      }
      val gone = (to - begins - from).coerceIn(0, held)
      left.copyInto(left, 0, gone, held)
      right.copyInto(right, 0, gone, held)
      held -= gone
      from += gone
      at = to
      next = to
    }
  }

  /** Reads on until it has the sound before this sample of the round, or there is no more. */
  private fun fill(until: Int) {
    while (!isAtEnd && from + held < until) {
      if (!source.next()) { isAtEnd = true; return }
      val starts = ((source.at - loop.from) * rate).roundToInt()
      // A hole in the sound is silence; what is there already, or lies before what was asked for, is left out.
      val hole = (starts - (from + held)).let { if (it == 1 || it == -1) 0 else it } // one is rounding
      val quiet = maxOf(0, hole)
      val known = minOf(source.count, maxOf(0, -hole))
      val room = held + quiet + source.count - known
      if (room > left.size) { left = left.copyOf(room * 2); right = right.copyOf(room * 2) }
      left.fill(0f, held, held + quiet)
      right.fill(0f, held, held + quiet)
      source.left.copyInto(left, held + quiet, known, source.count)
      source.right.copyInto(right, held + quiet, known, source.count)
      held = room
    }
  }
}

/** Hands a film's sound to the engine that makes the film, so that it comes with its picture. */
class FilmInput(private val engine: Engine, loop: MovieLoop, source: SoundSource) : AutoCloseable {
  private val rate = source.rate
  private val sound = FilmSound(loop, source)
  private val input = engine.input(rate).also(engine::plug)
  private var written = 0
  private val left = FloatArray(PIECE)
  private val right = FloatArray(PIECE)

  /** Before the engine makes the `seconds` of the film from `now` on. */
  fun give(now: Double, seconds: Double) {
    val to = ceil((now + seconds + LEAD) * rate).toInt()
    while (written < to) {
      // In small pieces: of one as long as its lead, as the first would be, the engine expects the next too late.
      val next = minOf(to, written + PIECE)
      sound.read(written..<next, left, right)
      // Sooner by what the engine holds every sound back. What is due before the film begins is not heard.
      input.write(left, right, next - written, next / rate - now - engine.busDelay, isFresh = written == 0)
      written = next
    }
  }
  override fun close() {
    engine.plug(null)
    input.close()
  }
  private companion object {
    const val LEAD = 0.25
    const val PIECE = 1024
  }
}
