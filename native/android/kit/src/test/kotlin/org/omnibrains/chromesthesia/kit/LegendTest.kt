package org.omnibrains.chromesthesia.kit

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LegendTest {
  @Test
  fun roundsHalfAwayFromZero() {
    assertEquals(1.0, roundHalfAwayFromZero(0.5))
    assertEquals(2.0, roundHalfAwayFromZero(1.5))
    assertEquals(3.0, roundHalfAwayFromZero(2.5))
    assertEquals(-1.0, roundHalfAwayFromZero(-0.5))
    assertEquals(-2.0, roundHalfAwayFromZero(-1.5))
    assertEquals(-3.0, roundHalfAwayFromZero(-2.5))
    assertEquals(0.0, roundHalfAwayFromZero(0.49999999999999994))
    assertEquals(-0.0, roundHalfAwayFromZero(-0.49999999999999994))
    assertEquals(0, roundHalfAwayFromZero(-0.49999999999999994).toInt())
  }

  @Test
  fun appOnlyTraitsHaveWords() {
    val expected = mapOf(
      "edges" to "A sharper edge",
      "texture" to "Rougher",
      "size" to "A larger area",
    )
    for ((trait, phrase) in expected) {
      val legend = Legend(
        frequency = listOf(trait),
        amplitude = listOf(trait),
        enabled = listOf(true),
        pitchMode = "octaves",
        semis = 12.0,
        freqMod = 0.0,
        freqRange = 0.0,
        wheel = "even",
      )
      assertEquals(Legend.Kind.RAMP, legend.kind)
      assertEquals(trait, legend.trait)
      assertEquals("$phrase is higher", legend.pitch)
      assertEquals("$phrase is louder", legend.loud)
    }
  }

  @Test
  fun allDisabledMeansAllVoicesCountAndFirstTieWins() {
    val legend = Legend(
      frequency = listOf("height", "x", "height", "x"),
      amplitude = listOf("size", "edges", "edges", "size"),
      enabled = listOf(false, false, false, false),
      pitchMode = "picture",
      semis = 0.0,
      freqMod = 0.0,
      freqRange = 880.0,
      wheel = "even",
    )
    assertEquals("height", legend.trait)
    assertEquals("Higher up is higher", legend.pitch)
    assertEquals("A larger area is louder", legend.loud)
  }

  @Test
  fun engineLegendHandlesModesVoicesAndAppTraits() {
    Engine(48000.0).use { engine ->
      val pitch = Parameter.named("voiceMappings.frequency")
      val loud = Parameter.named("voiceMappings.amplitude")
      val heightIndex = pitch.choices.indexOf("height").toDouble()
      val hueIndex = pitch.choices.indexOf("hue").toDouble()

      for (voice in 0 until 16) {
        engine[pitch, voice] = if (voice < 5) heightIndex else hueIndex
      }
      for ((count, expected) in listOf(8 to "height", 16 to "hue", 24 to "hue", 32 to "hue")) {
        engine[Parameter.named("voiceCount")] = count.toDouble()
        assertEquals(expected, engine.legend().trait, "voiceCount=$count")
      }

      engine[Parameter.named("pitchMode")] = 1.0 // linear
      for ((nth, trait) in pitch.choices.withIndex()) {
        for (voice in 0 until 16) {
          engine[pitch, voice] = nth.toDouble()
          engine[loud, voice] = nth.toDouble()
        }
        val legend = engine.legend()
        assertEquals(trait, legend.trait)
        assertTrue(legend.pitch.isNotEmpty(), "empty pitch for $trait")
        assertTrue(legend.loud.isNotEmpty(), "empty loud for $trait")
      }

      engine[Parameter.named("playOnMotion")] = 1.0
      assertEquals("What moves plays, and more of it is louder", engine.legend(isLive = true).loud)

      engine[Parameter.named("soundMode")] = Parameter.named("soundMode").choices.indexOf("colour").toDouble()
      for (voice in 0 until 16) engine[pitch, voice] = hueIndex
      val colourLegend = engine.legend()
      assertEquals(Legend.Kind.RAMP, colourLegend.kind)
      assertEquals("height", colourLegend.trait)
      assertEquals("Color picks the instrument. Higher up is higher", colourLegend.pitch)

      engine[Parameter.named("soundMode")] = Parameter.named("soundMode").choices.indexOf("score").toDouble()
      val scoreLegend = engine.legend(isLive = true)
      assertEquals("height", scoreLegend.trait)
      assertEquals("Higher up is higher", scoreLegend.pitch)
      assertEquals("Brighter is louder", scoreLegend.loud)
    }
  }

  @Test
  fun engineColourCircleAndScalesMatchJson() {
    val scaleParam = Parameter.named("scaleName")
    assertTrue(scaleParam.choices.all { Legend.web.scales[it] != null })

    Engine(48000.0).use { engine ->
      engine[Parameter.named("hueWheel")] = 0.0 // even
      engine[Parameter.named("colourMode")] = 0.0 // oklab
      engine[Parameter.named("isScaleLocked")] = 0.0
      engine[Parameter.named("isSequencerEnabled")] = 0.0
      val chromatic = engine.colourCircle()
      assertTrue(chromatic.isEven)
      assertEquals(12, chromatic.arcs.size)
      assertEquals("C♯", chromatic.arcs[1].name)

      engine[Parameter.named("isScaleLocked")] = 1.0
      engine[Parameter.named("quantizeAmount")] = 1.0
      engine[Parameter.named("rootNoteIndex")] = 0.0
      engine[scaleParam] = scaleParam.choices.indexOf("Pentatonic Major").toDouble()
      assertEquals(listOf("C", "D", "E", "G", "A"), engine.colourCircle().arcs.map { it.name })
    }
  }

  @Test
  fun namedWheelTieChoosesFirstSpot() {
    // On newton, spots (0, 2) and (30, 4) are both 15 degrees from 15/360; the first in the list (2) wins.
    assertEquals(2.0, Legend.pitchClass("newton", 15.0 / 360.0))
    // On scriabin, spots (0, 0) and (30, 7) tie at 15 degrees -> 0 wins; (120, 9) and (190, 4) tie at 155 -> 9 wins.
    assertEquals(0.0, Legend.pitchClass("scriabin", 15.0 / 360.0))
    assertEquals(9.0, Legend.pitchClass("scriabin", 155.0 / 360.0))
    // Across the 360/0 wrap, newton's (275, 0) and (0, 2) tie at 317.5 degrees -> (0, 2) comes first in the list.
    assertEquals(2.0, Legend.pitchClass("newton", 317.5 / 360.0))
  }

  @Test
  fun namePlacesRemembersResetsAndAvoidsEarlierNames() {
    val places = NamePlaces()
    val space = NamePlaces.Box(0.0, 0.0, 200.0, 200.0)
    // Point 0 at right edge has no room right, so it chooses left (side 1).
    val step1 = places.place(
      points = listOf(NamePlaces.Point(0, 180.0, 100.0, 30.0)),
      height = 18.0,
      gap = 10.0,
      space = space,
      clear = emptyList(),
    )
    assertEquals(140.0, assertNotNull(step1[0]).x)

    // Move point 0 left where both right and left fit: it keeps left (side 1).
    val step2 = places.place(
      points = listOf(NamePlaces.Point(0, 100.0, 100.0, 30.0)),
      height = 18.0,
      gap = 10.0,
      space = space,
      clear = emptyList(),
    )
    assertEquals(60.0, assertNotNull(step2[0]).x)

    // Omit point 0 so it loses its saved side.
    val step3 = places.place(points = emptyList(), height = 18.0, gap = 10.0, space = space, clear = emptyList())
    assertNull(step3[0])

    // Reintroduce point 0 with a second overlapping point: 0 goes right again, 1 is forced left.
    val step4 = places.place(
      points = listOf(
        NamePlaces.Point(0, 100.0, 100.0, 30.0),
        NamePlaces.Point(1, 105.0, 100.0, 30.0),
      ),
      height = 18.0,
      gap = 10.0,
      space = space,
      clear = emptyList(),
    )
    assertEquals(110.0, assertNotNull(step4[0]).x)
    assertEquals(65.0, assertNotNull(step4[1]).x)
  }
}
