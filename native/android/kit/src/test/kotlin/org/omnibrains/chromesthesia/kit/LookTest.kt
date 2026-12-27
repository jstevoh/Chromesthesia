package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.omnibrains.chromesthesia.kit.ask.readLook
import org.omnibrains.chromesthesia.kit.ask.toFields
import kotlin.math.abs
import kotlin.math.sin
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LookTest {
  @Test
  fun hexParsesStrictlyAndRoundsHalfAwayFromZero() {
    assertEquals(RGB(1.0, 0x99 / 255.0, 0x66 / 255.0), RGB.fromHex("#ff9966"))
    assertEquals(RGB(1.0, 0.0, 0x80 / 255.0), RGB.fromHex("#FF0080"))
    assertNull(RGB.fromHex("#12345"))
    assertNull(RGB.fromHex("#+12345"))
    assertNull(RGB.fromHex("#１23456"))
    assertNull(RGB.fromHex("123456"))
    assertNull(RGB.fromHex("#1234567"))

    // 0.5 / 255 and 1.5 / 255 round away from zero to 1 and 2, matching Swift's rounded().
    assertEquals("#010203", RGB(0.5 / 255.0, 1.5 / 255.0, 2.5 / 255.0).hex)
    assertEquals("#00ff00", RGB(-0.2, 1.4, 0.0).hex)
  }

  @Test
  fun readsAndWritesALook() {
    val fields = JsonObject(
      mapOf(
        "visualPalette" to JsonArray(listOf(JsonPrimitive("#FF0080"), JsonPrimitive("#00ff80"))),
        "visualPaletteName" to JsonPrimitive("Mine"),
        "visualColorMode" to JsonPrimitive("auto"),
        "visualBackgroundFilter" to JsonPrimitive("high-contrast"),
        "isVisualsEvolving" to JsonPrimitive(true),
        "visualsEvolutionAmount" to JsonPrimitive(0.6),
      ),
    )
    val look = assertNotNull(readLook(fields))
    assertEquals(listOf("#ff0080", "#00ff80"), look.palette.map { it.hex })
    assertTrue(look.isAuto)
    assertEquals("Noir", look.filter.name)
    assertTrue(look.drifts)
    assertEquals(0.6, look.drift)
    assertEquals(look, readLook(look.toFields()))

    // The shipped patches are sounds: the picture keeps its colours when one is chosen.
    for (patch in Shared.json("patches").jsonArray) {
      assertNull(readLook(patch.jsonObject.getValue("data").jsonObject))
    }

    // What makes no sense falls back to where a look starts.
    val odd = assertNotNull(
      readLook(
        JsonObject(
          mapOf(
            "visualPalette" to JsonArray(listOf(JsonPrimitive("red"))),
            "visualBackgroundFilter" to JsonPrimitive("url(#spy)"),
            "visualsEvolutionAmount" to JsonPrimitive(7),
          ),
        ),
      ),
    )
    assertEquals(Look().palette, odd.palette)
    assertEquals(PictureFilter.plain, odd.filter)
    assertEquals(1.0, odd.drift)
  }

  @Test
  fun offersWhatTheWebDoes() {
    assertEquals(6, Look.offered.palettes.size)
    assertEquals(8, Look.offered.pictures.size)
    assertEquals(6, PictureFilter.all.size)
    assertTrue(Look.offered.palettes.all { it.colours.size == 3 })
    assertTrue(Look.offered.pictures.values.all { it.size == 3 })
    assertEquals(3, Look.offered.start.size)
    assertEquals(RGB(0.2, 0.5, 0.9), PictureFilter.plain.shown(RGB(0.2, 0.5, 0.9)))
  }

  @Test
  fun filtersAsCssDoes() {
    data class Case(val id: String, val from: List<Double>, val css: List<Double>, val lighter: Double)

    val made = listOf(
      Case("trippy", listOf(200.0, 120.0, 60.0), listOf(125.0, 155.0, 0.0), 1.0),
      Case("trippy", listOf(70.0, 110.0, 190.0), listOf(172.0, 71.0, 255.0), 1.0),
      Case("trippy", listOf(140.0, 140.0, 140.0), listOf(140.0, 140.0, 140.0), 1.0),
      Case("high-contrast", listOf(200.0, 120.0, 60.0), listOf(159.0, 107.0, 69.0), 1.0),
      Case("high-contrast", listOf(70.0, 110.0, 190.0), listOf(59.0, 84.0, 136.0), 1.0),
      Case("high-contrast", listOf(140.0, 140.0, 140.0), listOf(125.0, 125.0, 125.0), 1.0),
      Case("lens-flare", listOf(200.0, 120.0, 60.0), listOf(222.0, 116.0, 37.0), 1.0),
      Case("lens-flare", listOf(70.0, 110.0, 190.0), listOf(56.0, 109.0, 214.0), 1.0),
      Case("lens-flare", listOf(140.0, 140.0, 140.0), listOf(141.0, 141.0, 141.0), 1.0),
      Case("dreamy", listOf(200.0, 120.0, 60.0), listOf(207.0, 127.0, 62.0), 1.07),
      Case("dreamy", listOf(70.0, 110.0, 190.0), listOf(80.0, 115.0, 186.0), 1.07),
      Case("dreamy", listOf(140.0, 140.0, 140.0), listOf(150.0, 146.0, 138.0), 1.07),
    )
    for ((id, from, css, lighter) in made) {
      val filter = assertNotNull(PictureFilter.all.firstOrNull { it.id == id })
      val shown = filter.shown(RGB(from[0] / 255.0, from[1] / 255.0, from[2] / 255.0))
      val off = listOf(shown.red, shown.green, shown.blue).zip(css).maxOf { (got, want) -> abs(got * 255.0 - want / lighter) }
      val limit = if (id == "dreamy") 6.0 else 2.0
      assertTrue(off <= limit, "$id makes $shown of $from, not $css: $off off")
    }
  }

  @Test
  fun drifts() {
    fun parts(look: Look): List<Double> = look.palette.flatMap { listOf(it.red, it.green, it.blue) }

    val dice = Random(7)
    var look = Look(drift = 1.0)
    val filters = mutableSetOf<String>()
    repeat(400) {
      val before = look
      look = look.driftOn(dice)
      val old = parts(before)
      val next = parts(look)
      val jump = old.zip(next).maxOf { (a, b) -> abs(a - b) }
      assertTrue(jump < 5.001 / 255.0, "a jump: $jump")
      assertTrue(next.all { it in 0.0..1.0 })
      filters.add(look.filter.id)
    }
    assertNotEquals(Look().palette, look.palette)
    assertTrue(filters.size > 3, "filters met: $filters")

    val still = Look(isAuto = true, drift = 0.0)
    assertEquals(still, still.driftOn(dice))

    // Zero drift with manual palette also stays within range without throwing.
    val manualStill = Look(isAuto = false, drift = 0.0)
    assertEquals(manualStill.palette, manualStill.driftOn(dice).palette)
  }

  private fun seen(x: Double, y: Double, hertz: Double?, under: RGB? = null) =
    ScanPoint(id = 0, x = x, y = y, hertz = hertz, under = under)

  @Test
  fun drawsPointsInTheirColours() {
    val art = PointArt()
    val calm = PointStyle(Look(palette = listOf(RGB(1.0, 0.0, 0.0), RGB(0.0, 1.0, 0.0)))).copy(calm = true)
    val points = listOf(seen(0.5, 0.5, 440.0), seen(0.25, 0.25, 220.0), seen(1.5, -2.0, null), seen(0.75, 0.75, 330.0))

    val glows = art.marks(points, 400.0, 800.0, 0.0, calm).mapNotNull { if (it.shape is PointArt.Shape.Glow) it.colour else null }
    assertEquals(listOf(RGB(1.0, 0.0, 0.0), RGB(0.0, 1.0, 0.0), RGB(0.0, 1.0, 0.0)), glows)

    val rings = art.marks(points, 400.0, 800.0, 0.0, calm).mapNotNull {
      val shape = it.shape
      if (shape is PointArt.Shape.Ring && it.colour == RGB.WHITE) shape.at else null
    }
    assertEquals(listOf(PointArt.Point(400.0, 0.0)), rings)

    val auto = listOf(seen(0.5, 0.5, 440.0, under = RGB(1.0, 0.75, 0.0)))
    assertTrue(art.marks(auto, 400.0, 800.0, 0.0, calm.copy(isAuto = true)).any { it.colour == RGB(0.0, 0.25, 1.0) })
    assertTrue(art.marks(points, 400.0, 800.0, 0.0, calm.copy(points = false)).isEmpty())
    assertTrue(art.marks(points, 400.0, 800.0, 0.0, calm.copy(palette = emptyList())).any { it.shape is PointArt.Shape.Glow && it.colour == RGB.WHITE })
  }

  @Test
  fun trailsFadeAndGo() {
    val style = PointStyle().copy(lines = false)
    fun left(after: Double): Double {
      val art = PointArt()
      art.marks(listOf(seen(0.1, 0.1, 440.0)), 400.0, 800.0, 10.0, style)
      return art.marks(listOf(seen(0.9, 0.9, 440.0)), 400.0, 800.0, 10.0 + after, style).sumOf { mark ->
        val shape = mark.shape
        if (shape is PointArt.Shape.Dots && PointArt.Point(40.0, 80.0) in shape.at) mark.alpha else 0.0
      }
    }

    val soon = left(0.05)
    val later = left(0.21)
    assertTrue(soon > 0.3 && abs(later / soon - 0.368) < 0.01, "$soon, then $later")
    assertEquals(0.0, left(0.5))

    val art = PointArt()
    var most = 0
    for (n in 0 until 3000) {
      val time = n / 60.0
      val y = 0.5 + 0.4 * sin(time)
      val points = List(16) { seen(it / 16.0, y, 440.0) }
      most = maxOf(most, art.marks(points, 400.0, 800.0, 20.0 + time, style).size)
    }
    assertTrue(most < 16 * 4 + 16 * 3, "$most marks")

    val calmStyle = style.copy(calm = true)
    val calmMarks = art.marks(listOf(seen(0.5, 0.5, 440.0)), 400.0, 800.0, 100.0, calmStyle)
    assertEquals(calmMarks, art.marks(listOf(seen(0.5, 0.5, 440.0)), 400.0, 800.0, 101.3, calmStyle))
  }
}
