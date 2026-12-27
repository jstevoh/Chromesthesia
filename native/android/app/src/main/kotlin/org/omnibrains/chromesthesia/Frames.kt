package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import java.nio.ByteBuffer

/** Gives the engine what moves on the screen, frame by frame and small: a video's or the camera's. On the main thread. */
internal class Frames(private val synth: Synth) {
  private val small = Bitmap.createBitmap(Picture.WIDTH, Picture.HEIGHT, Bitmap.Config.ARGB_8888)
  private val rgba = ByteBuffer.allocateDirect(small.byteCount)
  private val brush = Paint(Paint.FILTER_BITMAP_FLAG)
  private val whole = Rect(0, 0, small.width, small.height)
  /** The same with left and right changed over. */
  private val mirror = Matrix().apply { setScale(-1f, 1f, small.width / 2f, 0f) }

  /** `seen` is the part of the frame that the screen shows. */
  fun give(frame: Bitmap, seen: Rect, isMirrored: Boolean = false) {
    Canvas(small).apply { if (isMirrored) setMatrix(mirror) }.drawBitmap(frame, seen, whole, brush)
    rgba.rewind()
    small.copyPixelsToBuffer(rgba)
    synth.seen = rgba
    synth.engine.setFrame(rgba, small.width, small.height, System.nanoTime() / 1e9)
  }

  companion object {
    /** The middle of a frame of `wide` by `high`, as much as a screen shows whose width is `shape` times its height. */
    fun middle(wide: Int, high: Int, shape: Float): Rect {
      val w = minOf(wide.toFloat(), high * shape).toInt().coerceAtLeast(1)
      val h = minOf(high.toFloat(), wide / shape).toInt().coerceAtLeast(1)
      val left = (wide - w) / 2
      val top = (high - h) / 2
      return Rect(left, top, left + w, top + h)
    }
  }
}
