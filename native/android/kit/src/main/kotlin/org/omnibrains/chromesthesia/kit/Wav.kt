package org.omnibrains.chromesthesia.kit

import java.io.File
import java.io.IOException
import java.io.RandomAccessFile

/** Sound as a WAV file with 24 bits and two sides, like the web app's. Whole after each `add`, so that what was written before a full disk or a crash still plays. */
class Wav(val file: File, private val rate: Int) {
  private val to = RandomAccessFile(file, "rw").apply { setLength(0) }
  private var bytes = ByteArray(0)
  /** Samples written to each side. */
  var frames = 0L
    private set

  init { head() }

  /** The next of the sound, left and right in turn. */
  fun add(sound: FloatArray, count: Int = sound.size / 2) {
    // A WAV file's length is a number of 32 bits: 4 GB, which is four hours.
    if ((frames + count) * STEP + HEAD > 0xFFFF_FFFFL) throw IOException("A sound file can’t be longer.")
    if (bytes.size < count * STEP) bytes = ByteArray(count * STEP)
    for (nth in 0..<count * 2) {
      val value = Math.round(sound[nth].coerceIn(-1f, 1f) * 8_388_607.0).toInt()
      for (byte in 0..2) bytes[nth * 3 + byte] = (value shr (8 * byte)).toByte()
    }
    to.seek(HEAD + frames * STEP)
    to.write(bytes, 0, count * STEP)
    frames += count
    head()
  }

  fun close() = to.close()

  private fun head() {
    val long = frames * STEP
    val head = java.nio.ByteBuffer.allocate(HEAD).order(java.nio.ByteOrder.LITTLE_ENDIAN)
    head.put("RIFF".toByteArray()).putInt((long + HEAD - 8).toInt()).put("WAVEfmt ".toByteArray()).putInt(16)
    head.putShort(1).putShort(2).putInt(rate).putInt(rate * STEP).putShort(STEP.toShort()).putShort(24)
    head.put("data".toByteArray()).putInt(long.toInt())
    to.seek(0)
    to.write(head.array())
  }

  companion object {
    const val HEAD = 44
    /** Bytes for one sample on both sides. */
    const val STEP = 6
  }
}
