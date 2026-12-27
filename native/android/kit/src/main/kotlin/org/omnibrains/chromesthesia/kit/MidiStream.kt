package org.omnibrains.chromesthesia.kit

/** Android hands MIDI over as a row of bytes, a message or many or half of one. This gives them on one by one, with 0 for a byte that a message doesn't have. */
class MidiStream(private val each: (status: Int, a: Int, b: Int) -> Unit) {
  private var status = 0 // of the channel's message that goes on: one like it may come without saying so again
  private var first = -1

  fun take(bytes: ByteArray, from: Int = 0, count: Int = bytes.size - from) {
    for (at in from..<from + count) {
      val byte = bytes[at].toInt() and 0xFF
      when {
        byte >= 0xF8 -> each(byte, 0, 0) // a clock's: it may stand in the middle of another
        byte == 0xF2 -> { status = byte; first = -1 } // a clock's place in the song
        byte >= 0xF0 -> { status = 0; first = -1 } // a device's own words, up to the next message. None of them is for us
        byte >= 0x80 -> { status = byte; first = -1 }
        status == 0 -> {}
        status in 0xC0..0xDF -> each(status, byte, 0)
        first < 0 -> first = byte
        else -> { each(status, first, byte); first = -1; if (status == 0xF2) status = 0 }
      }
    }
  }
}
