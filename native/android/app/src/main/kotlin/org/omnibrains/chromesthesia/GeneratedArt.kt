package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import androidx.core.graphics.withSave
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random

/**
 * A new picture each time: a field of plasma, one of six figures over it, a little color fringe and darker corners. It is the
 * web's (src/art/generated.ts), drawn from the same chances in the same order, so that the two can be held next to each other.
 */
object GeneratedArt {
  /** A square picture. `chance` gives numbers from 0 up to 1. It takes a moment, so not on the main thread. */
  fun draw(size: Int = 1280, chance: () -> Double = { Random.nextDouble() }): Bitmap {
    val image = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val colors = palettes[(chance() * palettes.size).toInt()].map { Color.parseColor("#$it") }
    Brush(image, colors, chance).apply {
      val turned = plasma()
      when ((chance() * 6).toInt()) {
        0 -> spirals()
        1 -> rings(turned)
        2 -> kaleidoscope()
        3 -> curves()
        4 -> mandala()
        else -> wormhole()
      }
      finish()
    }
    // On black, as it is seen.
    return Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also { whole -> Canvas(whole).run { drawColor(Color.BLACK); drawBitmap(image, 0f, 0f, null) } }
  }

  private val palettes = listOf(
    "ff0080 ff00ff 8000ff 0080ff 00ffff 00ff80",
    "ff3300 ff9900 ffff00 33ff00 00ffcc 0033ff",
    "ff006e ff4dff 4dffff ffff4d ff4d4d 4dff4d",
    "0affef f72585 7209b7 3a86ff ffbe0b fb5607",
    "39ff14 ff073a 0ff0fc ff6eff fff01f ff6600",
    "fe019a bc13fe 05ffa1 01ff07 ffe800 ff6900",
    "ff124f ff00a0 fe75fe 7a04eb 120458 00d4ff",
  ).map { it.split(" ") }

  /** The web's canvas is 512 units a side, whatever its pixels. */
  private const val SIZE = 512.0
  private const val TURN = 2 * PI

  private class Pixel(var red: Double = 0.0, var green: Double = 0.0, var blue: Double = 0.0, var alpha: Double = 255.0)

  private class Brush(private val image: Bitmap, private val colors: List<Int>, private val chance: () -> Double) {
    private val canvas = Canvas(image).apply { scale((image.width / SIZE).toFloat(), (image.height / SIZE).toFloat()) }
    private val all = RectF(0f, 0f, SIZE.toFloat(), SIZE.toFloat())

    private fun color() = colors[(chance() * colors.size).toInt()]
    /** Everything over the plasma is light on light. */
    private fun light(alpha: Double) = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { blendMode = BlendMode.SCREEN; this.alpha = (alpha * 255).roundToInt() }
    private fun line(color: Int, width: Double, alpha: Double) = light(1.0).apply {
      style = Paint.Style.STROKE
      this.color = color
      strokeWidth = width.toFloat()
      strokeMiter = 10f
      this.alpha = (alpha * 255).roundToInt()
    }
    /**
     * Null is the web's `transparent`, a black one. The web mixes the colors and their alpha each by itself. Android has multiplied
     * them first, which is another, brighter curve, so the way to nothing is given in small steps, between which the two are alike.
     */
    private fun gradient(x: Double, y: Double, radius: Double, vararg stops: Pair<Double, Int?>): Shader {
      val places = mutableListOf(stops[0].first)
      val mixed = mutableListOf(stops[0].second ?: 0)
      for ((from, to) in stops.toList().zipWithNext()) {
        val (a, b) = (from.second ?: 0) to (to.second ?: 0)
        val steps = if (Color.alpha(a) == Color.alpha(b)) 1 else 16
        for (step in 1..steps) {
          val t = step.toDouble() / steps
          fun part(of: (Int) -> Int) = (of(a) + (of(b) - of(a)) * t).roundToInt()
          places += from.first + (to.first - from.first) * t
          mixed += Color.argb(part(Color::alpha), part(Color::red), part(Color::green), part(Color::blue))
        }
      }
      return RadialGradient(x.toFloat(), y.toFloat(), radius.toFloat(), mixed.toIntArray(), places.map { it.toFloat() }.toFloatArray(), Shader.TileMode.CLAMP)
    }
    private fun stroke(steps: IntRange, paint: Paint, at: (Int) -> Pair<Double, Double>) {
      val path = Path()
      for (step in steps) at(step).let { (x, y) -> if (step == steps.first) path.moveTo(x.toFloat(), y.toFloat()) else path.lineTo(x.toFloat(), y.toFloat()) }
      canvas.drawPath(path, paint)
    }
    /** Puts pixels in place of all there is. They are made at 512 a side: what is in them has no edges, and more would only take longer. */
    private fun put(pixel: (Double, Double, Pixel) -> Unit) {
      val side = SIZE.toInt()
      val bytes = ByteArray(side * side * 4)
      val one = Pixel()
      for (y in 0..<side) for (x in 0..<side) {
        pixel(x.toDouble(), y.toDouble(), one)
        val at = (y * side + x) * 4
        fun give(nth: Int, value: Double) { bytes[at + nth] = (value * one.alpha / 255).coerceIn(0.0, 255.0).roundToInt().toByte() }
        give(0, one.red); give(1, one.green); give(2, one.blue)
        bytes[at + 3] = one.alpha.toInt().toByte()
      }
      val made = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888).apply { copyPixelsFromBuffer(ByteBuffer.wrap(bytes)) }
      canvas.drawBitmap(made, null, all, Paint(Paint.FILTER_BITMAP_FLAG).apply { blendMode = BlendMode.SRC })
    }

    /** Returns how far its colors are turned round the circle, in degrees. */
    fun plasma(): Double {
      val seed = chance() * 100
      val f1 = 3 + chance() * 8
      val f2 = 2 + chance() * 6
      val f3 = 4 + chance() * 10
      val turned = chance() * 360
      val middleX = 0.5 - sin(seed * 0.1) * 0.3
      val middleY = 0.5 - cos(seed * 0.1) * 0.3
      put { x, y, to ->
        val nx = x / SIZE
        val ny = y / SIZE
        val far = sqrt((nx - middleX) * (nx - middleX) + (ny - middleY) * (ny - middleY))
        val v = (sin(nx * f1 + seed) + sin(ny * f2 + seed * 0.7) + sin((nx + ny) * f3 * 0.5 + seed * 1.3) + sin(far * f1 * 2.5 + seed)) / 4
        val hue = ((v + 1) * 180 + turned) % 360 / 60
        val sat = 0.8 + v * 0.2
        val light = 0.35 + abs(v) * 0.35
        val q = if (light < 0.5) light * (1 + sat) else light + sat - light * sat
        val p = 2 * light - q
        fun part(place: Double): Double {
          val t = place / 6 % 1
          return 255 * when {
            t < 1.0 / 6 -> p + (q - p) * 6 * t
            t < 1.0 / 2 -> q
            t < 2.0 / 3 -> p + (q - p) * (2.0 / 3 - t) * 6
            else -> p
          }
        }
        to.red = part(hue + 2); to.green = part(hue); to.blue = part(hue + 4)
      }
      return turned
    }

    fun spirals() {
      var burst = 0
      while (burst < 4 + (chance() * 4).toInt()) { // asked again each time round, as on the web
        burst++
        val cx = chance() * SIZE
        val cy = chance() * SIZE
        val arms = 3 + (chance() * 7).toInt()
        val turns = 2 + chance() * 5
        val glow = gradient(cx, cy, SIZE * 0.5, 0.0 to color(), 0.5 to color(), 1.0 to null)
        val alpha = 0.4 + chance() * 0.4
        for (arm in 0..<arms) {
          val color = color()
          stroke(0..<300, line(color, 1 + chance() * 6, alpha)) { step ->
            val t = step / 300.0
            val angle = arm.toDouble() / arms * TURN + t * TURN * turns
            val r = t * SIZE * 0.48
            cx + cos(angle) * r to cy + sin(angle) * r
          }
        }
        canvas.drawCircle(cx.toFloat(), cy.toFloat(), (SIZE * 0.5).toFloat(), light(0.15).apply { shader = glow })
      }
    }

    fun rings(turned: Double) {
      val centers = List(3 + (chance() * 4).toInt()) { Triple(chance() * SIZE, chance() * SIZE, 8 + chance() * 30) }
      put { x, y, to ->
        var v = 0.0
        for ((cx, cy, f) in centers) v += sin(sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / SIZE * f * TURN)
        v = (v / centers.size + 1) / 2
        val hue = (v * 1080 + turned) % 360 / 360
        fun part(aside: Double) = sin((hue + aside) * TURN) * 127 + 128
        to.red = part(0.0); to.green = part(0.333); to.blue = part(0.667); to.alpha = floor(v * 180 + 40)
      }
    }

    fun kaleidoscope() = canvas.withSave {
      val segments = (2 + (chance() * 5).toInt()) * 2
      translate((SIZE / 2).toFloat(), (SIZE / 2).toFloat())
      for (segment in 0..<segments) withSave {
        rotate((segment * 360.0 / segments).toFloat())
        val alpha = 0.5 + chance() * 0.4
        var i = 0
        while (i < 8 + (chance() * 12).toInt()) {
          val t = i / 12.0
          val r1 = t * SIZE * 0.5
          val r2 = (t + 0.1) * SIZE * 0.5
          val a1 = 360.0 / segments * chance()
          val wide = 360.0 / segments * (0.5 + chance() * 0.5)
          i++
          val glow = gradient(0.0, 0.0, r2, r1 / r2 to color(), 1.0 to null)
          val r = r2.toFloat()
          drawArc(-r, -r, r, r, a1.toFloat(), wide.toFloat(), true, light(alpha).apply { shader = glow })
        }
      }
    }

    fun curves() {
      val pairs = listOf(3 to 2, 5 to 4, 7 to 6, 8 to 7, 5 to 3, 11 to 8)
      val (across, down) = pairs[(chance() * pairs.size).toInt()]
      val layers = 18 + (chance() * 20).toInt()
      for (layer in 0..<layers) {
        val t = layer.toDouble() / layers
        val phase = chance() * TURN
        val r = (0.1 + t * 0.8) * SIZE * 0.5
        val color = color()
        stroke(0..500, line(color, 1 + (1 - t) * 8, 0.25 + chance() * 0.5)) { step ->
          val at = step / 500.0 * TURN
          SIZE / 2 + sin(across * at + phase) * r to SIZE / 2 + sin(down * at) * r
        }
      }
    }

    fun mandala() {
      val rings = 5 + (chance() * 5).toInt()
      for (ring in 1..rings) {
        val petals = ring * (3 + (chance() * 3).toInt())
        val r = ring.toDouble() / rings * SIZE * 0.47
        for (petal in 0..<petals) {
          val angle = petal.toDouble() / petals * TURN
          val x = SIZE / 2 + cos(angle) * r
          val y = SIZE / 2 + sin(angle) * r
          val glow = gradient(x, y, r * 0.45, 0.0 to color(), 0.6 to color(), 1.0 to null)
          canvas.drawCircle(x.toFloat(), y.toFloat(), (r * 0.45).toFloat(), light(0.3 + chance() * 0.45).apply { shader = glow })
        }
      }
    }

    fun wormhole() {
      val cx = SIZE * (0.3 + chance() * 0.4)
      val cy = SIZE * (0.3 + chance() * 0.4)
      val twist = (chance() - 0.5) * 4
      for (i in 60 downTo 1) canvas.withSave {
        val t = i / 60.0
        val r = (t * SIZE * 0.48).toFloat()
        translate(cx.toFloat(), cy.toFloat())
        rotate(Math.toDegrees(t * twist).toFloat())
        scale(1f, (0.4 + chance() * 0.6).toFloat())
        color() // the web makes a gradient of it here and leaves it
        val color = color()
        val width = 2 + chance() * 8
        drawOval(-r, -r, r, r, line(color, width, 0.2 + chance() * 0.5))
      }
    }

    /** The fringe, then the corners. */
    fun finish() {
      val copy = image.copy(Bitmap.Config.ARGB_8888, false)
      for ((right, down) in listOf(-4f to 2f, 4f to -2f)) canvas.drawBitmap(copy, null, RectF(all).apply { offset(right, down) }, light(0.25))
      canvas.drawRect(all, Paint().apply {
        shader = gradient(SIZE / 2, SIZE / 2, SIZE * 0.75, 0.0 to null, 0.2 to null, 1.0 to Color.BLACK)
        alpha = (0.55 * 255).roundToInt()
      })
    }
  }
}
