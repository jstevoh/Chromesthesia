package org.omnibrains.chromesthesia

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.font.createFontFamilyResolver
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import org.omnibrains.chromesthesia.kit.PictureFilter
import org.omnibrains.chromesthesia.kit.PointArt
import org.omnibrains.chromesthesia.kit.PointStyle
import org.omnibrains.chromesthesia.kit.ScanPoint
import kotlin.math.roundToInt

/** The points at one moment, taken on the main thread, to be drawn on another. `at` is a second of the sound. */
internal class Shot(val at: Double, val points: List<ScanPoint>, val playhead: Double?, val style: PointStyle, val scene: Picture.Scene, val filter: PictureFilter)

/**
 * The pictures of a film: what the app shows, a picture that fills the frame, through its filter, with the points and their
 * notes on it. The picture is drawn once, and copied under the points of each frame. For one thread at a time.
 */
internal class FilmArt(context: Context, val width: Int, val height: Int) {
  /** Pixels to one dp of the screen that the app's sizes are made for, a phone's 402 across. */
  private val scale = minOf(width, height) / 402f
  private val density = Density(scale, 1f)
  private val measurer = TextMeasurer(createFontFamilyResolver(context), density, LayoutDirection.Ltr, cacheSize = 128)
  private val scope = CanvasDrawScope()
  private val trails = PointArt()
  private val ground = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.BLACK) }
  private val page = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
  private val canvas = Canvas(page)
  private val on = androidx.compose.ui.graphics.Canvas(canvas)
  private val brush = Paint(Paint.FILTER_BITMAP_FLAG)
  private val whole = Rect(0, 0, width, height)

  /** The picture from now on: its middle fills the film. Black until the first. */
  fun show(picture: Bitmap, filter: PictureFilter) {
    brush.colorFilter = filter.matrix?.let(::ColorMatrixColorFilter)
    val seen = Frames.middle(picture.width, picture.height, width.toFloat() / height)
    // Blurred small and drawn large again, which is most of the blur and little of the work.
    val by = (filter.blur * scale / SPREAD).roundToInt().coerceAtLeast(1)
    if (filter.blur <= 0) Canvas(ground).drawBitmap(picture, seen, whole, brush) else {
      val small = Bitmap.createBitmap(width / by, height / by, Bitmap.Config.ARGB_8888)
      Canvas(small).drawBitmap(picture, seen, Rect(0, 0, small.width, small.height), brush)
      soften(small)
      brush.colorFilter = null
      Canvas(ground).drawBitmap(small, null, whole, brush)
    }
  }

  /** One picture of the film. It is the same bitmap each time. */
  fun draw(shot: Shot, seconds: Double): Bitmap {
    canvas.drawBitmap(ground, 0f, 0f, null)
    scope.draw(density, LayoutDirection.Ltr, on, Size(width.toFloat(), height.toFloat())) { points(trails, measurer, shot.points, shot.playhead, shot.style, seconds) }
    return page
  }

  private companion object {
    /** The spread of 1, 2, 3, 2, 1, in pixels. */
    const val SPREAD = 1.155

    /** Each pixel becomes 1, 2, 3, 2, 1 ninths of its row's around it, and then of its column's. */
    fun soften(picture: Bitmap) {
      val (w, h) = picture.width to picture.height
      val from = IntArray(w * h).also { picture.getPixels(it, 0, w, 0, 0, w, h) }
      val to = IntArray(w * h)
      fun along(from: IntArray, to: IntArray, lines: Int, long: Int, line: Int, step: Int) {
        for (y in 0..<lines) for (x in 0..<long) {
          var red = 0
          var green = 0
          var blue = 0
          for (d in -2..2) {
            val color = from[y * line + (x + d).coerceIn(0, long - 1) * step]
            val part = 3 - kotlin.math.abs(d)
            red += (color shr 16 and 0xFF) * part
            green += (color shr 8 and 0xFF) * part
            blue += (color and 0xFF) * part
          }
          to[y * line + x * step] = (0xFF shl 24) or ((red + 4) / 9 shl 16) or ((green + 4) / 9 shl 8) or ((blue + 4) / 9)
        }
      }
      along(from, to, h, w, w, 1)
      along(to, from, w, h, 1, w)
      picture.setPixels(from, 0, w, 0, 0, w, h)
    }
  }
}
