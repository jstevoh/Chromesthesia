package org.omnibrains.chromesthesia

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.IBinder

/**
 * Keeps the sound going with the screen off or another app in front: Android stops an app that is out of sight unless a
 * service says, in a notification, that it plays. It makes no sound itself. The notification is also what the lock screen
 * and headphones' buttons speak to, and they can stop it.
 */
class PlayingService : Service() {
  private var session: MediaSession? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == STOP) stopSound?.invoke()
    val session = session ?: MediaSession(this, "Chromesthesia").also { session = it }
    session.setCallback(object : MediaSession.Callback() {
      override fun onStop() { stopSound?.invoke() }
      override fun onPause() { stopSound?.invoke() }
    })
    session.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, playing).putString(MediaMetadata.METADATA_KEY_ARTIST, "Chromesthesia").build())
    session.setPlaybackState(PlaybackState.Builder().setActions(PlaybackState.ACTION_STOP or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE).setState(PlaybackState.STATE_PLAYING, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f).build())
    session.isActive = true
    startForeground(1, notification(session), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    isRunning = true
    // Stopped before it had begun, which Android would take for a crash if it were done sooner; or the system had ended the app.
    if (stopSound == null) stopSelf()
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    isRunning = false
    session?.release()
    session = null
  }

  private fun notification(session: MediaSession): Notification {
    getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, "Playing", NotificationManager.IMPORTANCE_LOW))
    val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    val stop = PendingIntent.getService(this, 0, Intent(this, PlayingService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
    return Notification.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.playing).setContentTitle(playing).setContentText("Chromesthesia").setContentIntent(open).setOngoing(true).setVisibility(Notification.VISIBILITY_PUBLIC)
      .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.stop), "Stop", stop).build())
      .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(0))
      .build()
  }

  companion object {
    private const val CHANNEL = "playing"
    private const val STOP = "stop"
    /** What plays, in words, and how to stop it. The app is one process and plays one thing, so these are its own. */
    private var playing = ""
    private var stopSound: (() -> Unit)? = null
    private var isRunning = false

    /** Call it while the app is on the screen: Android allows no start from behind. */
    fun begin(context: Context, name: String, stop: () -> Unit) {
      playing = name
      stopSound = stop
      context.startForegroundService(Intent(context, PlayingService::class.java))
    }
    fun end(context: Context) {
      stopSound = null
      if (isRunning) context.stopService(Intent(context, PlayingService::class.java))
    }
  }
}
