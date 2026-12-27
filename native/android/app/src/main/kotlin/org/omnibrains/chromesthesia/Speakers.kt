package org.omnibrains.chromesthesia

import org.omnibrains.chromesthesia.kit.Engine

/** speakers.cpp, one function for one. It is in the engine's own library, which the engine has loaded. */
internal object SpeakersCore {
  external fun create(engine: Long, rate: Int): Long
  external fun destroy(speakers: Long)
  external fun start(speakers: Long): String?
  external fun stop(speakers: Long)
  external fun played(speakers: Long): Double
}

/** The way to the speakers. Close it before its engine. */
class Speakers(engine: Engine) : AutoCloseable {
  private val core = SpeakersCore.create(engine.address, engine.sampleRate.toInt())

  /** What is wrong, or null when it plays. */
  fun start(): String? = SpeakersCore.start(core)
  fun stop() = SpeakersCore.stop(core)
  /** Seconds of sound the speakers have taken since the first start. */
  val played: Double get() = SpeakersCore.played(core)
  override fun close() = SpeakersCore.destroy(core)
}
