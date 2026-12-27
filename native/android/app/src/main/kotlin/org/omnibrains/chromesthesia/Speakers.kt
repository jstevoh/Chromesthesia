package org.omnibrains.chromesthesia

import org.omnibrains.chromesthesia.kit.Engine

/** speakers.cpp, one function for one. It is in the engine's own library, which the engine has loaded. */
internal object SpeakersCore {
  external fun create(engine: Long, rate: Int): Long
  external fun destroy(speakers: Long)
  external fun start(speakers: Long): String?
  external fun stop(speakers: Long)
  external fun played(speakers: Long): Double
  external fun began(speakers: Long): Double
}

/** Where the sound goes. A test on a machine without Android's audio has one of its own. */
interface Output : AutoCloseable {
  /** What is wrong, or null when it plays. */
  fun start(): String?
  fun stop()
  /** Seconds of sound taken since the first start. */
  val played: Double
  /** The second of System.nanoTime at which second 0 of the sound was heard, or would have been without its pauses. Null while that can't be told. */
  val start: Double?
}

/** The way to the speakers. Close it before its engine. */
class Speakers(engine: Engine) : Output {
  private val core = SpeakersCore.create(engine.address, engine.sampleRate.toInt())

  override fun start(): String? = SpeakersCore.start(core)
  override fun stop() = SpeakersCore.stop(core)
  override val played: Double get() = SpeakersCore.played(core)
  override val start: Double? get() = SpeakersCore.began(core).takeIf { it > 0 }
  override fun close() = SpeakersCore.destroy(core)
}
