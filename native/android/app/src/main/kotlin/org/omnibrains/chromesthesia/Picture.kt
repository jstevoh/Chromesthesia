package org.omnibrains.chromesthesia

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import org.omnibrains.chromesthesia.kit.Engine
import java.nio.ByteBuffer

/** A picture that fills the screen, and the part of it that shows, small, for the engine: a point plays the color seen under it. */
class Picture(val image: Bitmap) {
  /** `shape` is the width of what shows over its height. */
  fun giveTo(engine: Engine, shape: Float) {
    val wide = minOf(image.width.toFloat(), image.height * shape).toInt().coerceAtLeast(1)
    val high = minOf(image.height.toFloat(), image.width / shape).toInt().coerceAtLeast(1)
    val left = (image.width - wide) / 2
    val top = (image.height - high) / 2
    val small = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
    Canvas(small).drawBitmap(image, Rect(left, top, left + wide, top + high), Rect(0, 0, WIDTH, HEIGHT), Paint(Paint.FILTER_BITMAP_FLAG))
    // ARGB_8888 is the name; red comes first in memory, as the engine wants it.
    val rgba = ByteBuffer.allocate(WIDTH * HEIGHT * 4)
    small.copyPixelsToBuffer(rgba)
    engine.setPicture(rgba.array(), WIDTH, HEIGHT)
  }

  companion object {
    /** The size the web app scans at, whatever the picture's. */
    const val WIDTH = 320
    const val HEIGHT = 180

    /** One of our own, "aurora", upright or wide. */
    fun ours(assets: AssetManager, name: String, tall: Boolean) =
      Picture(assets.open("$name-${if (tall) "tall" else "wide"}.jpg").use { BitmapFactory.decodeStream(it) })
  }
}
