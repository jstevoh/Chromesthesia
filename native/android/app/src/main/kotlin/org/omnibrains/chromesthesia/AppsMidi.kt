package org.omnibrains.chromesthesia

import android.media.midi.MidiDeviceService
import android.media.midi.MidiReceiver

/**
 * This app as a MIDI device that other apps can play and listen to. Android starts it when one of them opens it, and it only
 * hands on: what comes goes to `ear`, which is there while the app is, and what the app sends goes to whoever listens.
 */
class AppsMidi : MidiDeviceService() {
  override fun onCreate() { super.onCreate(); now = this }
  override fun onDestroy() { if (now === this) now = null; super.onDestroy() }
  override fun onGetInputPortReceivers(): Array<MidiReceiver> = arrayOf(object : MidiReceiver() {
    override fun onSend(bytes: ByteArray, offset: Int, count: Int, timestamp: Long) { ear?.send(bytes, offset, count, timestamp) }
  })

  internal companion object {
    @Volatile private var now: AppsMidi? = null
    @Volatile var ear: MidiReceiver? = null
    /** On any thread. Nobody may be listening. */
    fun send(bytes: ByteArray, at: Long) { now?.outputPortReceivers?.firstOrNull()?.send(bytes, 0, bytes.size, at) }
  }
}
