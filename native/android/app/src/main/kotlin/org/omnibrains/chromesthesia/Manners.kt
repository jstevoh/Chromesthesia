package org.omnibrains.chromesthesia

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager

/**
 * How music behaves on a phone: another app's music stops for it, it stops for a call and for another app's music, and it
 * stops when headphones are pulled out, so that nobody's pocket begins to play aloud. As in AudioOutput.swift, it doesn't
 * go on by itself afterwards. For a moment's sound, such as a message's, Android turns it down and up by itself.
 */
class Manners(private val context: Context, private val stop: () -> Unit) {
  private val audio = context.getSystemService(AudioManager::class.java)
  private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
    .setOnAudioFocusChangeListener { if (it == AudioManager.AUDIOFOCUS_LOSS || it == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) stop() }
    .build()
  private val unplugged = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = stop()
  }
  private var isHeld = false

  /** Asks for the speakers. False during a call. */
  fun begin(): Boolean {
    if (isHeld) return true
    if (audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false
    // The system's own message, which no other app can send.
    context.registerReceiver(unplugged, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
    isHeld = true
    return true
  }

  /** Gives them back: the other app's music may go on. */
  fun end() {
    if (!isHeld) return
    isHeld = false
    context.unregisterReceiver(unplugged)
    audio.abandonAudioFocusRequest(focus)
  }
}
