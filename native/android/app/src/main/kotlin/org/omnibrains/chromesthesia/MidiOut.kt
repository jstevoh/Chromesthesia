package org.omnibrains.chromesthesia

import org.omnibrains.chromesthesia.kit.Engine
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * Takes the engine's notes and sends each when its sound is heard, on a thread of its own. The first half of it is what
 * MIDIPorts.swift does with its timer.
 */
internal class MidiOut(private val engine: Engine, private val start: () -> Double?, private val send: (ByteArray, Long) -> Unit) : AutoCloseable {
  private val thread: ScheduledExecutorService = ScheduledThreadPoolExecutor(1) { Thread(it, "MIDI").apply { priority = Thread.MAX_PRIORITY } }
  private var turns: java.util.concurrent.ScheduledFuture<*>? = null

  // The thread's own.
  private val waiting = mutableListOf<Engine.MidiMessage>()
  /** Channel and note of those that sound where they were sent. */
  private val held = mutableSetOf<Int>()
  /** Start was sent, and no Stop. */
  private var isClocking = false

  /** Whether anybody listens. */
  fun turn(on: Boolean) {
    if (on == (turns != null)) return
    turns?.cancel(false)
    turns = if (on) thread.scheduleAtFixedRate(::pass, 0, 5, TimeUnit.MILLISECONDS) else null
  }
  /** Ends the notes that sound, for when they are to go somewhere else or the engine isn't asked for sound any more, and so can't. Waits for it. */
  fun letGo() = inTurn {
    engine.takeMidi()
    waiting.clear()
    for (key in held.toList()) give(0x80 or (key shr 8), key and 127, 0, System.nanoTime())
    if (isClocking) give(0xFC, 0, 0, System.nanoTime())
  }
  private fun inTurn(work: () -> Unit) { runCatching { thread.submit(work).get(300, TimeUnit.MILLISECONDS) } }

  /** Sends what is due. The rest waits here, because a device may play what it gets without a look at its time. */
  internal fun pass() {
    val new = engine.takeMidi()
    if (new.isNotEmpty()) { waiting += new; waiting.sortBy { it.at } } // those of one moment stay in their order
    val now = System.nanoTime()
    val start = start() ?: (now / 1e9 - (waiting.firstOrNull()?.at ?: 0.0)) // no speakers to ask: at once
    while (waiting.isNotEmpty()) {
      val at = ((waiting.first().at + start) * 1e9).toLong()
      if (at > now + 6_000_000) break
      val one = waiting.removeAt(0)
      give(one.status, one.a, one.b, at)
    }
  }
  private fun give(status: Int, a: Int, b: Int, at: Long) {
    if (status >= 0xF0) { // the clock's: a byte alone, but for the place in the song
      if (status == 0xFA || status == 0xFB) isClocking = true else if (status == 0xFC) isClocking = false
      return send(if (status == 0xF2) byteArrayOf(status.toByte(), a.toByte(), b.toByte()) else byteArrayOf(status.toByte()), at)
    }
    val key = status and 15 shl 8 or a
    when (status and 0xF0) {
      0x90 -> held += key
      0x80 -> if (!held.remove(key)) return // ended already, or never sent there
    }
    send(byteArrayOf(status.toByte(), a.toByte(), b.toByte()), at)
  }

  override fun close() {
    letGo()
    turn(false)
    thread.shutdown()
    thread.awaitTermination(300, TimeUnit.MILLISECONDS)
  }
}
