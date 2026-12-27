package org.omnibrains.chromesthesia.kit

/**
 * Another's MIDI clock on its way to the engine. A device dates its messages by System.nanoTime and the engine goes by the seconds of its
 * sound, and where those lie can't be told while no speakers run: its Start is what makes the app play. So what comes then waits here.
 */
class ClockLine(private val engine: Engine, /** The second of System.nanoTime at which second 0 of the sound was heard, if that can be told. */ private val start: () -> Double?) {
  private class Said(val status: Int, val a: Int, val b: Int, val at: Double)
  private val waiting = ArrayDeque<Said>()

  /** On any thread, `at` in System.nanoTime. */
  @Synchronized fun take(status: Int, a: Int, b: Int, at: Long) {
    if (status !in MESSAGES) return
    waiting += Said(status, a, b, at / 1e9)
    // A second at 300 BPM and more. Of those before it only the last Start, Stop or place says anything, and that comes again with the next Start.
    while (waiting.size > MOST) waiting.removeAt(waiting.indexOfFirst { it.status == 0xF8 }.coerceAtLeast(0))
    val start = start() ?: return
    while (waiting.isNotEmpty()) waiting.removeFirst().let { engine.hearClock(it.status, it.a, it.b, it.at - start) }
  }
  /** Nobody is followed any more, or somebody else. */
  @Synchronized fun forget() {
    waiting.clear()
    engine.forgetClock()
  }

  companion object {
    /** A pulse, Start, Continue, Stop, and the place in the song. */
    val MESSAGES = setOf(0xF8, 0xFA, 0xFB, 0xFC, 0xF2)
    private const val MOST = 160
  }
}
