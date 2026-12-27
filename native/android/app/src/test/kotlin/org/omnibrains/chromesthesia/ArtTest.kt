package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.math.abs

/** The generated pictures beside the website's, from the same chances: ArtTests.swift. */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35])
class ArtTest {
  /** The web's chances from a seed. */
  private fun chances(seed: Int): () -> Double {
    var s = seed.toLong()
    return { s = s * 16807 % 2147483647; s / 2147483647.0 }
  }

  /** 16 by 16 colors, rows from the top, as the fixture has them. */
  private fun small(image: Bitmap): List<Double> {
    assertEquals(image.width, image.height)
    val w = image.width
    val cell = w / 16
    val pixels = IntArray(w * w).also { image.getPixels(it, 0, w, 0, 0, w, w) }
    val sums = DoubleArray(16 * 16 * 3)
    for (y in 0..<w) for (x in 0..<w) for (k in 0..2) sums[(y / cell * 16 + x / cell) * 3 + k] += (pixels[y * w + x] shr (16 - 8 * k) and 255).toDouble()
    assertTrue("a pixel lets light through", pixels.all { it ushr 24 == 255 })
    return sums.map { it / (cell * cell) }
  }
  private fun apart(a: List<Double>, b: List<Double>) = a.zip(b).sumOf { (x, y) -> abs(x - y) } / a.size

  @Test fun makesTheWebsPictures() {
    var top = File("").absoluteFile
    while (!File(top, "scripts/fixtures/native-art.json").exists()) top = top.parentFile!!
    val web = Json.parseToJsonElement(File(top, "scripts/fixtures/native-art.json").readText()).jsonArray.map { it.jsonObject }
    assertEquals(6, web.map { it.getValue("figure") }.toSet().size)
    val figures = mutableSetOf<String>()
    val far = web.map { one ->
      val figure = one.getValue("figure").jsonPrimitive.content
      val seed = one.getValue("seed").jsonPrimitive.int
      val drawn = GeneratedArt.draw(512, chances(seed))
      val apart = apart(small(drawn), one.getValue("colours").jsonArray.map { it.jsonPrimitive.double })
      if (figures.add(figure)) java.io.File(System.getProperty("pictures")!!, "android-art-$figure.png").apply { parentFile!!.mkdirs() }.outputStream().use { drawn.compress(Bitmap.CompressFormat.PNG, 100, it) }
      println("$figure $seed: %.2f of 255 from the web's".format(apart))
      "$figure $seed" to apart
    }
    assertEquals("another picture than the web's", emptyList<Any>(), far.filter { it.second >= 3 })
    // Larger it is the same picture, and each one is a new one.
    val first = web.first()
    assertTrue(apart(small(GeneratedArt.draw(1024, chances(first.getValue("seed").jsonPrimitive.int))), first.getValue("colours").jsonArray.map { it.jsonPrimitive.double }) < 4)
    assertTrue(apart(small(GeneratedArt.draw(256)), small(GeneratedArt.draw(256))) > 3)
  }
}
