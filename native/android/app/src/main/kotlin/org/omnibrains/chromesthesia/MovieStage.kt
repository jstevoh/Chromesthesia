package org.omnibrains.chromesthesia

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.viewinterop.AndroidView
import org.omnibrains.chromesthesia.kit.MovieLoop
import org.omnibrains.chromesthesia.kit.PictureFilter
import kotlin.math.roundToInt

/** A video that fills the screen, round and round, and is what the points play. */
@Composable
fun MovieStage(scene: Picture.Film, filter: PictureFilter, modifier: Modifier) {
  val synth = LocalSynth.current
  // Round the view and not on it, so that the frames taken from it for the points keep their own colors.
  key(scene) {
    AndroidView({ MovieView(it, scene, synth) { synth.trouble = "That video could not be played." } }, modifier.graphicsLayer { colorFilter = filter.colorFilter }, onRelease = MovieView::end) { it.follow(synth.isPlaying) }
  }
}

/**
 * The frame the screen shows is the one the points read: whenever a new one is on the view, the same one is taken from it,
 * small, and the part that can be seen goes to the engine. The video's own sound goes there too, by VideoSound.
 */
internal class MovieView(context: Context, private val scene: Picture.Film, private val synth: Synth, private val fail: () -> Unit) : TextureView(context), TextureView.SurfaceTextureListener {
  /** There while there is something to draw on: Android takes that away behind another app, and brings it back. */
  private var player: MediaPlayer? = null
  private var surface: Surface? = null
  private val small = Frames(synth)
  /** A frame as it is, before what is beyond the screen's edge is left out. */
  private var whole: Bitmap? = null
  /** How many frames the engine was given, for the test. */
  var frames = 0
    private set

  private var isPlaying = false
  private var isReady = false
  /** Waits for its first frame, or it would stand there black. */
  private var isFirst = false
  /** Where it was when Android took its place on the screen away. */
  private var at = 0f
  private var loop: MovieLoop? = null

  init { surfaceTextureListener = this }

  /** It moves while the app plays, and stands still with it. */
  fun follow(playing: Boolean) {
    isPlaying = playing
    if (!isReady) return
    synth.movie?.isHeard = playing
    if (playing) player?.start() else if (!isFirst) player?.pause()
  }

  fun end() {
    if (isReady) { at = synth.movie?.seconds ?: 0f; loop = synth.movie?.loop; synth.movie?.end(); synth.movie = null }
    isReady = false
    player?.release()
    player = null
    surface?.release()
    surface = null
  }

  override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
    end()
    val player = MediaPlayer().also { player = it }
    player.setOnErrorListener { _, _, _ -> fail(); true }
    player.setOnVideoSizeChangedListener { _, _, _ -> fill() }
    player.setOnPreparedListener {
      isReady = true
      isFirst = true
      synth.movie = Movie(it, synth) { file -> scene.open(context, file, isTall = width < height) }.also { its ->
        loop?.let { was -> its.turn(was) }
        its.isHeard = isPlaying
        if (at > 0) its.go(at)
      }
      it.start()
    }
    try {
      scene.open(context, player, isTall = width < height)
      player.setSurface(Surface(texture).also { surface = it })
      player.prepareAsync()
    } catch (e: Exception) { fail() } // a file that is gone, or that this phone can't read
  }
  override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) = fill()
  override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean { end(); return true }

  /** Android draws a video as wide and as high as its view. This gives it its own shape back and lets the longer side stand over. */
  private fun fill() {
    val (across, down) = over() ?: return
    setTransform(Matrix().apply { setScale(across, down, width / 2f, height / 2f) })
  }
  /** How many times as wide and as high as the view the video is, once it fills it. */
  private fun over(): Pair<Float, Float>? {
    val player = player ?: return null
    if (player.videoWidth <= 0 || player.videoHeight <= 0 || width <= 0 || height <= 0) return null
    val its = player.videoWidth.toFloat() / player.videoHeight
    val ours = width.toFloat() / height
    return if (its > ours) its / ours to 1f else 1f to ours / its
  }

  override fun onSurfaceTextureUpdated(texture: SurfaceTexture) {
    val player = player ?: return
    val (across, down) = over() ?: return
    // getBitmap doesn't know the matrix: it gives the whole frame, at the size it is asked for.
    val wide = (Picture.WIDTH * across).roundToInt().coerceAtMost(player.videoWidth.coerceAtLeast(Picture.WIDTH))
    val high = (Picture.HEIGHT * down).roundToInt().coerceAtMost(player.videoHeight.coerceAtLeast(Picture.HEIGHT))
    val frame = whole?.takeIf { it.width == wide && it.height == high } ?: Bitmap.createBitmap(wide, high, Bitmap.Config.ARGB_8888).also { whole = it }
    getBitmap(frame)
    val seenWide = (wide / across).roundToInt()
    val seenHigh = (high / down).roundToInt()
    val left = (wide - seenWide) / 2
    val top = (high - seenHigh) / 2
    small.give(frame, Rect(left, top, left + seenWide, top + seenHigh))
    synth.recorder.wantsFrames?.let { (w, h) ->
      // As large as the film needs, and no larger than the video is.
      val by = minOf(1f, maxOf(w.toFloat() / player.videoWidth, h.toFloat() / player.videoHeight))
      synth.recorder.give(getBitmap(synth.recorder.room((player.videoWidth * by).roundToInt(), (player.videoHeight * by).roundToInt())))
    }
    frames++
    if (isFirst && !isPlaying) player.pause()
    isFirst = false
    synth.movie?.follow()
  }
}
