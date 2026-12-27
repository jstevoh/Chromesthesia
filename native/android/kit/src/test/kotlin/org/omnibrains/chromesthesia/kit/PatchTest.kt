package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PatchTest {
  private fun shippedDrone(name: String): Drone = Drone.shipped.first { it.name == name }
  private fun shippedSequence(name: String): StepSequence = StepSequence.shipped.first { it.name == name }

  @Test
  fun startsOnFourHarmonicsAndWebSequencerDefaults() {
    Engine(48000.0).use { engine ->
      val plain = Patch(name = "Plain", fields = emptyMap())
      engine.load(plain)
      assertEquals(listOf(55.0, 110.0, 165.0, 220.0), List(4) { engine[Parameter.named("droneVoices.freq"), it] })
      assertEquals(listOf(-0.5, 0.5, -0.5, 0.5), List(4) { engine[Parameter.named("droneVoices.pan"), it] })
      assertFalse(engine.isMoved(from = plain))
      assertEquals(0.0, engine[Parameter.named("isDroneEnabled")])

      val wave = Parameter.named("droneSequencerVoices.type")
      assertEquals(listOf("sine", "sine", "sine", "auto"), List(4) { wave.choices[engine[wave, it].toInt()] })
      assertEquals(listOf("Lead", "Bass", "Pad", "Perc"), Patch.voiceNames(emptyMap()))
    }
  }

  @Test
  fun trimFollowsPatchNamePresenceAndRenamedPatches() {
    assertEquals(0.0, Patch(name = "No origin", fields = emptyMap()).trim)
    assertEquals(PatchFormat.web.plainTrim, Patch(name = "Gone", fields = mapOf("patchName" to JsonPrimitive("Missing"))).trim)
    assertEquals(PatchFormat.web.plainTrim, Patch(name = "Null", fields = mapOf("patchName" to JsonNull)).trim)
    val first = Patch.shipped.first()
    assertEquals(first.trim, Patch(name = "Copy", fields = mapOf("patchName" to JsonPrimitive(first.name))).trim)
    val renamed = PatchFormat.web.renamed.entries.firstOrNull { (_, target) -> Patch.shipped.any { it.name == target } }
    if (renamed != null) {
      val expected = Patch.shipped.first { it.name == renamed.value }.trim
      assertEquals(expected, Patch(name = "Old", fields = mapOf("patchName" to JsonPrimitive(renamed.key))).trim)
    }
  }

  @Test
  fun keepsUnknownFieldsUnmovedElementsAndNullDistinctFromAbsent() {
    Engine(48000.0).use { engine ->
      val bpm = JsonPrimitive(120)
      val fields = mapOf(
        "unknownThing" to JsonPrimitive("keep me"),
        "bpm" to bpm,
        "dronePreset" to JsonNull,
        "rack" to JsonNull,
        "isScaleLocked" to JsonPrimitive(true),
      )
      val patch = Patch(name = "Keep", fields = fields)
      engine.load(patch)
      assertFalse(engine.isMoved(from = patch))

      val saved = engine.sound(of = patch).fields
      assertEquals(JsonPrimitive("keep me"), saved["unknownThing"])
      assertEquals(bpm, saved["bpm"])
      assertEquals(JsonNull, saved["dronePreset"])
      assertFalse("sequencerPreset" in saved)
      assertEquals(JsonNull, saved["rack"])
      assertEquals(JsonPrimitive(true), saved["isScaleLocked"])
      assertFalse("soundMode" in saved)
    }
  }

  @Test
  fun replacingEffectDropsPreviousSlidersAndSwitchingToNoneClearsThem() {
    Engine(48000.0).use { engine ->
      val patch = Patch(
        name = "FX",
        fields = mapOf(
          "characterEffect" to JsonPrimitive("drive"),
          "characterParams" to buildJsonObject {
            put("drive", 0.4)
            put("tone", 0.7)
            put("mix", 0.5)
          },
        ),
      )
      engine.load(patch)
      val chooser = Parameter.named("characterEffect")
      val params = Parameter.named("characterParams")
      engine[chooser] = chooser.choices.indexOf("crush").toDouble()
      for (nth in 0 until params.count) {
        engine[params, nth] = params.slider(nth, engine[chooser].toInt())?.usual ?: 0.0
      }
      val crushSaved = engine.sound(of = patch).fields["characterParams"]?.jsonObject
      assertNotNull(crushSaved)
      assertFalse("drive" in crushSaved)
      assertFalse("tone" in crushSaved)
      assertTrue("bitDepth" in crushSaved || "bits" in crushSaved || crushSaved.isNotEmpty())

      engine[chooser] = chooser.choices.indexOf("none").toDouble()
      assertEquals(JsonObject(emptyMap()), engine.sound(of = patch).fields["characterParams"])
    }
  }

  @Test
  fun writtenHandlesRackCablesAndSequencerVoiceNames() {
    Engine(48000.0).use { engine ->
      val patch = Patch(name = "Rack", fields = mapOf("rack" to JsonNull))
      engine.load(patch)
      val model = Parameter.named("rack.model")
      engine[model] = model.choices.indexOf("fold").toDouble()
      val rackNoCables = engine.sound(of = patch).fields["rack"]?.jsonObject
      assertNotNull(rackNoCables)
      assertEquals(JsonPrimitive("fold"), rackNoCables["model"])
      assertFalse("cables" in rackNoCables)

      val amount = Parameter.named("rack.cables.amount")
      engine[amount, 0] = 0.5
      val rackWithCable = engine.sound(of = patch).fields["rack"]?.jsonObject
      assertEquals(1, rackWithCable?.get("cables")?.jsonArray?.size)

      engine[model] = model.choices.indexOf("none").toDouble()
      assertEquals(JsonNull, engine.sound(of = patch).fields["rack"])

      val stepPitch = Parameter.named("droneSequencerVoices.pitch")
      engine[stepPitch, 3] = 75.0
      val voices = engine.sound(of = patch).fields[PatchFormat.SEQUENCE]?.jsonArray
      assertEquals(4, voices?.size)
      assertEquals(JsonPrimitive("Lead"), voices?.get(0)?.jsonObject?.get("name"))
      assertEquals(75.0, voices?.get(0)?.jsonObject?.get("pitch")?.jsonArray?.get(3)?.asJsonNumber())
    }
  }

  @Test
  fun aDroneLeavesNothingBehindAndShippedPatchKeepsItOff() {
    assertEquals(33, Drone.shipped.size)
    Engine(48000.0).use { engine ->
      val scene = shippedDrone("Deep Space Drone")
      val hum = shippedDrone("Industrial Hum")
      val vortex = shippedDrone("Vortex")
      val tide = shippedDrone("Slow Tide")

      engine.load(Patch(name = "Plain", fields = emptyMap()))
      engine.play(scene, after = null)
      assertEquals(0.6, engine[Parameter.named("droneMasterVolume")])
      assertEquals(300.0, engine[Parameter.named("droneLfoAmount")])
      assertEquals(0.4, engine[Parameter.named("droneReverbSend")])
      assertEquals(scene.trim, engine[Parameter.named("droneTrim")])

      engine.play(hum, after = scene)
      assertEquals(1.0, engine[Parameter.named("isDroneEnabled")])
      assertEquals(0.5, engine[Parameter.named("droneMasterVolume")])
      assertEquals(1200.0, engine[Parameter.named("droneFilterCutoff")])
      assertEquals(hum.trim, engine[Parameter.named("droneTrim")])
      for (key in listOf("droneLfoAmount", "droneSaturation", "droneReverbSend", "droneSubAmount")) {
        assertEquals(0.0, engine[Parameter.named(key)], key)
      }

      val manual = listOf("droneMasterVolume" to 0.3, "droneLfoAmount" to 200.0, "droneReverbSend" to 0.7, "droneSaturation" to 0.2)
      for ((key, value) in manual) engine[Parameter.named(key)] = value
      engine.play(vortex, after = hum)
      for ((key, value) in manual) assertEquals(value, engine[Parameter.named(key)], key)

      engine.play(tide, after = vortex)
      assertEquals(0.0, engine[Parameter.named("droneReverbSend")])
      assertEquals(0.3, engine[Parameter.named("droneMasterVolume")])
      engine.play(hum, after = tide)
      assertEquals(0.0, engine[Parameter.named("droneLfoAmount")])

      val first = Patch.shipped[0]
      val next = Patch.shipped[1]
      engine.load(first)
      engine.play(tide, after = null)
      engine[Parameter.named("droneSpread")] = 0.77
      val sound = engine.sound(of = first).named(after = tide)
      assertEquals(tide, sound.drone)
      assertEquals(tide, PatchFile.fromPatch(sound.name, sound.fields).let { Patch(name = it.name, fields = it.fields).drone })

      val kept = next.keepingDrone(of = sound)
      engine.load(kept)
      assertEquals(0.0, engine[Parameter.named("isDroneEnabled")])
      assertEquals(0.77, engine[Parameter.named("droneSpread")])
      assertEquals(tide.trim, engine[Parameter.named("droneTrim")])
      assertEquals(tide, kept.drone)
      assertEquals(next.name, kept.name)
      assertFalse(engine.isMoved(from = kept))

      val saved = Patch(id = "mine", name = "Mine", fields = emptyMap())
      assertNull(saved.keepingDrone(of = sound).drone)
    }
  }

  @Test
  fun setDroneOffTurnsOffBothDroneAndSequencer() {
    Engine(48000.0).use { engine ->
      engine.setDrone(true)
      engine[Parameter.named("isDroneSequencerEnabled")] = 1.0
      engine.setDrone(false)
      assertEquals(0.0, engine[Parameter.named("isDroneEnabled")])
      assertEquals(0.0, engine[Parameter.named("isDroneSequencerEnabled")])
    }
  }

  @Test
  fun sequencesClearSwingOnlyWithoutPreviousAndKeepVoiceNames() {
    assertEquals(20, StepSequence.shipped.size)
    Engine(48000.0).use { engine ->
      val swing = Parameter.named("droneSequencerSwing")
      val timbre = Parameter.named("seqRack.timbre")
      val first = Patch.shipped[0]
      val next = Patch.shipped[1]
      val pulse = shippedSequence("Minimal Pulse")
      val coast = shippedSequence("West Coast")
      val scene = shippedDrone("Deep Space Drone")

      engine.load(first)
      engine[swing] = 0.3
      engine[timbre] = 0.9
      engine.play(pulse, after = null)
      assertEquals(0.0, engine[swing])
      assertEquals(124.0, engine[Parameter.named("droneSequencerBpm")])
      assertEquals(0.9, engine[timbre])
      assertEquals(1.0, engine[Parameter.named("isDroneSequencerEnabled")])

      engine[swing] = 0.3
      engine.play(coast, after = pulse)
      assertEquals(0.3, engine[swing])
      assertEquals(0.5, engine[timbre])

      val sound = engine.sound(of = first).named(after = coast)
      assertEquals(coast, sound.sequence)
      assertEquals(listOf("Ping", "Answer", "Bass", "Glint"), Patch.voiceNames(sound.fields))

      val scened = sound.named(after = scene)
      val again = scened.named(after = coast).named(after = scene)
      assertNull(scened.sequence)
      assertNull(again.sequence)
      assertEquals(Patch.voiceNames(scene.fields), Patch.voiceNames(again.fields))

      val kept = next.keepingDrone(of = sound)
      engine.load(kept)
      assertEquals(0.0, engine[Parameter.named("isDroneSequencerEnabled")])
      assertEquals(92.0, engine[Parameter.named("droneSequencerBpm")])
      assertEquals(coast, kept.sequence)
      assertFalse(engine.isMoved(from = kept))
    }
  }

  @Test
  fun shuffleStepsKeepsToScaleAndRange() {
    Engine(48000.0).use { engine ->
      val scale = Parameter.named("scaleName")
      val pitch = Parameter.named("droneSequencerVoices.pitch")
      val isOn = Parameter.named("droneSequencerVoices.steps")
      engine[scale] = scale.choices.indexOf("Pentatonic Minor").toDouble()
      engine[Parameter.named("rootNoteIndex")] = 2.0
      engine.shuffleSteps(Random(7))

      val notes = List(64) { engine[pitch, it].toInt() }
      assertEquals(setOf(0, 3, 5, 7, 10), notes.map { (it - 2) % 12 }.toSet())
      assertTrue(notes.all { it in 26..60 })
      assertTrue(notes.toSet().size > 10)
      assertTrue((0 until 64).count { engine[isOn, it] == 1.0 } in 8..32)
    }
  }

  @Test
  fun catalogueGroupingPlaysAndAccentInsensitiveSearch() {
    val surfacePatch = Patch(
      name = "Café",
      about = "Warm pad",
      fields = mapOf(
        "voiceMappings" to JsonArray(
          listOf(buildJsonObject { put("cutoff", "edges") }),
        ),
      ),
    )
    assertEquals("Motion and texture patches, only in the app", surfacePatch.group)
    assertTrue(surfacePatch.matches("cafe"))
    assertTrue(surfacePatch.matches("WARM motion"))
    assertFalse(surfacePatch.matches("cafe bells"))

    val nonStringSurface = Patch(
      name = "Odd",
      fields = mapOf(
        "voiceMappings" to JsonArray(
          listOf(buildJsonObject { put("cutoff", "edges"); put("extra", 1) }),
        ),
      ),
    )
    assertEquals("Classic patches, free-flowing", nonStringSurface.group)

    val rackPatch = Patch(
      name = "Both",
      fields = mapOf("rack" to buildJsonObject { put("model", "bell"); put("bed", "fold") }),
    )
    assertEquals("Rack patches, Bell", rackPatch.group)
    assertEquals("Fold, Bell", rackPatch.plays)

    val grouped = Patch.grouped(listOf(nonStringSurface, rackPatch, surfacePatch))
    assertEquals(
      listOf("Motion and texture patches, only in the app", "Rack patches, Bell", "Classic patches, free-flowing"),
      grouped.map { it.first },
    )
  }
}
