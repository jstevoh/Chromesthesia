package org.omnibrains.chromesthesia.kit

import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MidiControlTest {
  @Test
  fun channelModeMessagesDoNothingEvenWhileLearning() {
    val target = MidiTable.web.targets.first { it.id == "bpm" }
    val knobs = MidiKnobs(emptyMap())
    knobs.learning = target.id
    val set = mutableMapOf<String, Double>()
    knobs.turn(cc = 120, channel = 0, data = 64, among = MidiTable.web.targets, value = { 120.0 }, set = { t, v -> set[t.id] = v })
    assertEquals(target.id, knobs.learning)
    assertTrue(knobs.bindings.isEmpty())
    assertTrue(set.isEmpty())
    assertFalse(knobs.isWaiting(target, 120.0))
  }

  @Test
  fun largerStepRaisesFloorAboveMin() {
    val scanSpeed = MidiTable.web.targets.first { it.id == "scanSpeed" }
    assertEquals(0.25, scanSpeed.value(0.0, largerStep = 0.25))
    assertEquals(0.1, scanSpeed.value(0.0))
    assertEquals(1000.0, scanSpeed.value(1.0, largerStep = 1000.0)) // as in Swift, no exception
  }

  @Test
  fun wildcardBindingEvictsAndGivesWay() {
    val knobs = MidiKnobs(mapOf("volume" to MidiKnobs.Binding(7)))
    knobs.bind("reverb", MidiKnobs.Binding(7, channel = 2))
    assertNull(knobs.bindings["volume"])
    assertEquals(MidiKnobs.Binding(7, channel = 2), knobs.bindings["reverb"])

    knobs.bind("filter", MidiKnobs.Binding(7))
    assertNull(knobs.bindings["reverb"])
    assertEquals(MidiKnobs.Binding(7, channel = null), knobs.bindings["filter"])
  }

  @Test
  fun absentControlKeepsPositionWithoutWaitingOrMoving() {
    val target = MidiTable.web.targets.first { it.id == "character1" }
    val knobs = MidiKnobs(mapOf(target.id to MidiKnobs.Binding(20, channel = 0)))
    val set = mutableMapOf<String, Double>()
    knobs.turn(cc = 20, channel = 0, data = 0, among = listOf(target), value = { null }, set = { t, v -> set[t.id] = v })
    assertTrue(set.isEmpty())
    assertTrue(knobs.isWaiting(target, 0.5))

    // Crossing from the kept zero position to full scale catches a control at 0.5.
    knobs.turn(cc = 20, channel = 0, data = 127, among = listOf(target), value = { 0.5 }, set = { t, v -> set[t.id] = v })
    assertEquals(1.0, set[target.id])
    assertFalse(knobs.isWaiting(target, 1.0))
  }

  @Test
  fun chordsCountDistinctNotesAndPickFirstSmallestNonChromaticScale() {
    val duplicate = MidiKey.from(listOf(60, 60, 64), pressed = 64)
    assertEquals(4, duplicate.root)
    assertNull(duplicate.scale)

    val octavePair = MidiKey.from(listOf(60, 72, 64), pressed = 64)
    assertEquals(0, octavePair.root)
    assertEquals("Pentatonic Major", octavePair.scale)

    val majorTriad = MidiKey.from(listOf(60, 64, 67, 72), pressed = 67)
    assertEquals(0, majorTriad.root)
    assertEquals("Pentatonic Major", majorTriad.scale)
    assertTrue(abs(majorTriad.hertz - 261.625565) < 1e-5)

    val low = MidiKey.from(listOf(12), pressed = 12)
    assertEquals(0, low.root)
    assertTrue(abs(low.hertz - 65.406391) < 1e-5)
  }

  @Test
  fun engineValueOfChecksEffectPresence() {
    val first = assertNotNull(MidiTarget.all.firstOrNull { it.id == "character1" })
    val effect = assertNotNull(first.parameter.effect)
    Engine(48000.0).use { engine ->
      assertNull(engine.valueOf(first))
      engine[effect] = 3.0
      assertEquals(0.5, engine.valueOf(first))
    }
  }
}
