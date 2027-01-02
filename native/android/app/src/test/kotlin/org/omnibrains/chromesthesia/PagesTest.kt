package org.omnibrains.chromesthesia

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.Line.Choice
import org.omnibrains.chromesthesia.Line.Dial
import org.omnibrains.chromesthesia.Line.Own
import org.omnibrains.chromesthesia.Line.Segments
import org.omnibrains.chromesthesia.Line.Toggle
import org.omnibrains.chromesthesia.kit.EffectSlot
import org.robolectric.annotation.Config
import kotlin.math.roundToInt

/** The other pages of the controls, line for line as in EffectControls.swift, DroneControls.swift, SequencerControls.swift and RackVoices.swift. */
@RunWith(OnThisMachine::class)
@Config(sdk = [35])
class PagesTest {
  @get:Rule val screen = createComposeRule()
  private val synth by lazy { silentSynth() }

  private fun percent(name: String, key: String, nth: Int? = null) = Dial(name, key, 0.0..1.0, "0 %", "100 %", nth)
  private fun seconds(name: String, key: String, to: Double, high: String, nth: Int) = Dial(name, key, 0.01..to, "10 ms", high, nth)
  private val slots = EffectSlot.all.map { it.name }
  /** The patch the app opens with has effects of its own. */
  private fun withoutEffects() { for (slot in EffectSlot.all) synth[slot.chooser.key] = 0.0 }
  private val output = listOf(
    percent("Reverb", "masterReverbSend"), percent("Glue compression", "masterCompression"), percent("Saturation", "masterSaturation"),
    Dial("Filter cutoff", "masterFilterCutoff", 0.0..1.0, "200 Hz", "Open"),
  )

  @Test fun withoutEffectsOnlyTheirMenusAndTheOutputAreThere() {
    withoutEffects()
    screen.showPage(synth) { EffectsPage() }
    screen.prove(synth, listOf("character", "movement", "diffusion", "texture").map { Own("${it}Effect") } + output)
  }

  @Test fun everyEffectBringsItsSlidersWhereTheyUsuallyAre() {
    withoutEffects()
    screen.showPage(synth) { EffectSlots(EffectSlot.all) }
    for (slot in EffectSlot.all) {
      slot.effects.forEachIndexed { at, effect ->
        screen.take(slot.chooser.key, effect.name)
        assertEquals(at.toDouble(), synth[slot.chooser.key], 0.0)
        for (nth in effect.sliders.indices) assertEquals("${effect.name} $nth", slot.sliders.slider(nth, at)!!.usual, synth[slot.sliders.key, nth], 1e-9)
        screen.prove(synth, EffectSlot.all.flatMap { one -> listOf(Own(one.chooser.key)) + if (one == slot) effect.sliders.mapIndexed { nth, name -> percent("${slot.name}: $name", slot.sliders.key, nth) } else emptyList() })
      }
      screen.take(slot.chooser.key, "None")
    }
  }

  private fun rack(rack: String, timbre: String) = listOf(percent(timbre, "$rack.timbre"), percent("Tone", "$rack.tone"), percent("Decay", "$rack.decay")) +
    listOfNotNull(percent("Hold", "$rack.hold").takeIf { rack == "seqRack" }) +
    listOf("Body", "Drift", "Space", "Size", "Shimmer", "Echo").map { percent(it, "$rack.${it.lowercase()}") } +
    listOf(Dial("Echo time", "$rack.echoTime", 0.05..1.5, "50 ms", "1.50 s"), Dial("Repeats", "$rack.echoFeedback", 0.0..0.9, "0 %", "90 %"))

  private fun drone(rack: List<Line>, voice: Int, depth: Dial) = listOf(
    Own("isDroneEnabled"), Own("drone-preset"), percent("Volume", "droneMasterVolume"),
    Dial("Cutoff", "droneFilterCutoff", 20.0..10_000.0, "20 Hz", "10000 Hz", byEar = true), Dial("Resonance", "droneFilterResonance", 0.1..20.0, "0.1", "20.0"),
    percent("Voice spread", "droneSpread"), percent("Saturation", "droneSaturation"), percent("Reverb", "droneReverbSend"), percent("Sub-harmonic", "droneSubAmount"),
    Own("droneLfoTarget"), Dial("Speed", "droneLfoFreq", 0.1..20.0, "0.1 Hz", "20.0 Hz"), depth, Own("drone-instrument"),
  ) + rack + listOf(
    Own("drone-voice"), Own("drone-wave"),
    Dial("Voice ${voice + 1}: Frequency", "droneVoices.freq", 20.0..2000.0, "20.0 Hz, D♯0", "2000.0 Hz, B6", voice, byEar = true),
    Dial("Voice ${voice + 1}: Detune", "droneVoices.detune", -50.0..50.0, "-50 ct", "50 ct", voice), percent("Voice ${voice + 1}: Volume", "droneVoices.volume", voice),
    seconds("Voice ${voice + 1}: Attack", "droneVoices.adsr.attack", 10.0, "10.00 s", voice), seconds("Voice ${voice + 1}: Decay", "droneVoices.adsr.decay", 10.0, "10.00 s", voice),
    percent("Voice ${voice + 1}: Sustain", "droneVoices.adsr.sustain", voice), seconds("Voice ${voice + 1}: Release", "droneVoices.adsr.release", 10.0, "10.00 s", voice),
  ) + slots.map { Own("drone${it}Effect") }

  @Test fun theDroneAndEachOfItsVoices() {
    synth["droneLfoTarget"] = 0.0
    synth["droneVoices.type"] = org.omnibrains.chromesthesia.kit.Parameter.named("droneVoices.type").choices.indexOf("sine").toDouble()
    screen.showPage(synth) { DronePage() }
    val hertz = Dial("Depth", "droneLfoAmount", 0.0..2000.0, "±0 Hz", "±2000 Hz")
    screen.prove(synth, drone(emptyList(), 0, hertz))
    screen.onNodeWithTag("drone-voice").performScrollTo()
    screen.onNodeWithContentDescription("Voice: 3").performClick()
    screen.prove(synth, drone(emptyList(), 2, hertz))
    screen.take("drone-wave", "Square")
    assertEquals("square", synth.chosen("droneVoices.type", 2))
    assertEquals("sine", synth.chosen("droneVoices.type", 0))
    screen.take("drone-instrument", "Bell")
    for (voice in 0..<4) assertEquals("bell", synth.chosen("droneVoices.type", voice))
    screen.prove(synth, drone(rack("droneRack", "Metal"), 2, hertz))
    screen.take("drone-wave", "String")
    screen.prove(synth, drone(rack("droneRack", "Timbre"), 2, hertz))
    screen.take("drone-instrument", "Classic")
    assertEquals("sine", synth.chosen("droneVoices.type", 3))
  }

  @Test fun theLfosDepthIsInTheUnitsOfWhatItMoves() {
    screen.showPage(synth) { DronePage() }
    val depths = listOf(2000.0 to ("±0 Hz" to "±2000 Hz"), 1.0 to ("±0 %" to "±100 %"), 1.0 to ("0 %" to "100 %"), 100.0 to ("±0 ct" to "±100 ct"), 10.0 to ("±0.0 Q" to "±10.0 Q"))
    val targets = org.omnibrains.chromesthesia.kit.Parameter.named("droneLfoTarget").choices
    assertEquals(depths.size, targets.size)
    for ((at, target) in targets.withIndex()) {
      screen.take("droneLfoTarget", target.replaceFirstChar(Char::titlecase))
      val (end, words) = depths[at]
      screen.prove(synth, drone(emptyList(), 0, Dial("Depth", "droneLfoAmount", 0.0..end, words.first, words.second)))
    }
  }

  @Test fun theDroneTakesItsSequencerAlongWhenItGoes() {
    screen.showPage(synth) { DronePage() }
    synth.turn("isDroneSequencerEnabled", true)
    val was = synth.isOn("isDroneEnabled")
    if (!was) { screen.onNodeWithTag("isDroneEnabled").performClick(); screen.waitForIdle() }
    assertTrue(synth.isOn("isDroneEnabled") && synth.isOn("isDroneSequencerEnabled"))
    screen.onNodeWithTag("isDroneEnabled").performClick()
    screen.waitForIdle()
    assertFalse(synth.isOn("isDroneEnabled") || synth.isOn("isDroneSequencerEnabled"))
  }

  private fun steps(row: Int, nth: Int, tempo: String): List<Line> {
    val place = row * 16 + nth
    val voice = synth.voiceNames[row]
    val step = "$voice, step ${nth + 1}"
    return listOf(Toggle("Sequencer", "isDroneSequencerEnabled"), Own("sequence-preset"), percent("Volume", "droneSequencerOverallVolume")) +
      (0..<4).flatMap { r -> (0..<16).map { Own("step.$r.$it") } } +
      listOf(
        Own("shuffle"), Own("step-on"), Dial("$step: Note", "droneSequencerVoices.pitch", 24.0..96.0, "C1", "C7", place), percent("$step: Volume", "droneSequencerVoices.volume", place),
        percent("$step: Chance", "droneSequencerVoices.probability", place), percent("$step: Length", "droneSequencerVoices.duration", place), Own("hear-step"),
        Own("droneSequencerSyncToGlobal"), Dial("Tempo", tempo, 40.0..240.0, "40 BPM", "240 BPM"), Dial("Swing", "droneSequencerSwing", 0.0..0.5, "0 %", "50 %"), Toggle("Keep to the patch's scale", "droneSequencerLinkToMatrix"),
        Toggle("Generative", "isSequencerGenerative"), Dial("Evolution", "sequencerMutationRate", 0.0..0.2, "0 %", "20 %"),
        Own("sequencer-instrument"), Own("sequencer-voice"), Own("sequencer-wave"),
        percent("$voice: Volume", "droneSequencerMasterVolumes", row), seconds("$voice: Attack", "droneSequencerVoices.adsr.attack", 1.0, "1.00 s", row), seconds("$voice: Decay", "droneSequencerVoices.adsr.decay", 1.0, "1.00 s", row),
        percent("$voice: Sustain", "droneSequencerVoices.adsr.sustain", row), seconds("$voice: Release", "droneSequencerVoices.adsr.release", 2.0, "2.00 s", row),
      ) + slots.map { Own("seq${it}Effect") }
  }

  @Test fun theSequencerAndTheStepThatIsChosen() {
    synth["droneSequencerVoices.type"] = org.omnibrains.chromesthesia.kit.Parameter.named("droneSequencerVoices.type").choices.indexOf("sine").toDouble()
    synth["droneSequencerVoices.steps"] = 0.0
    synth.turn("droneSequencerSyncToGlobal", false)
    screen.showPage(synth) { StepsPage() }
    screen.prove(synth, steps(0, 0, "droneSequencerBpm"))
    screen.onNodeWithTag("hear-step").assertIsNotEnabled()
    val key = "droneSequencerVoices.steps"
    val cell = screen.onNodeWithTag("step.2.9")
    cell.performScrollTo().performClick() // on, and chosen
    screen.waitForIdle()
    assertTrue(synth.isOn(key, 41))
    screen.onNodeWithTag("droneSequencerSyncToGlobal").performScrollTo().performClick()
    screen.waitForIdle()
    screen.prove(synth, steps(2, 9, "bpm"))
    cell.performScrollTo().performClick() // off
    screen.waitForIdle()
    assertEquals(0, (0..<64).count { synth.isOn(key, it) })
    screen.onNodeWithTag("step-on").performScrollTo().performClick()
    screen.waitForIdle()
    assertEquals(listOf(41), (0..<64).filter { synth.isOn(key, it) })
    screen.onNodeWithTag("step.2.1").performScrollTo().performClick()
    cell.performScrollTo().performClick() // on already, so only chosen
    screen.waitForIdle()
    assertTrue(synth.isOn(key, 41))
  }

  private val pitch = listOf(
    Dial("Lowest", "scoreLow", 30.0..1000.0, "30.0 Hz, B0", "1000.0 Hz, B5", byEar = true), Dial("Range", "scoreOctaves", 1.0..8.0, "1.0 octaves", "8.0 octaves"),
    Segments("Rows", "scoreRows", listOf("64", "128", "256")), Toggle("Keep to a scale", "isScaleLocked"), Choice("Scale", "scaleName", mapOf()), Choice("Root", "rootNoteIndex", mapOf(9 to "A"), all = 12),
  )
  private fun score(low: String, high: String, isOnTheBeat: Boolean) = listOf(Dial("Sweep", "scoreTime", 0.5..60.0, low, high, byEar = true), Own("scoreSynced")) +
    listOfNotNull(Dial("Tempo", "bpm", 40.0..240.0, "40 BPM", "240 BPM").takeIf { isOnTheBeat }) + listOf(
      Choice("Direction", "scoreDirection", mapOf(0 to "Left to right", 1 to "Right to left", 2 to "There and back")), percent("Detail", "scoreDetail"), percent("Light needed for a note", "triggerThreshold"),
      Dial("Fade", "scoreFade", 0.01..4.0, "10 ms", "4.00 s", byEar = true), percent("Stereo width", "scoreWidth"),
    ) + pitch

  @Test fun theScoresOwnControls() {
    synth["bpm"] = 120.0
    synth.turn("scoreSynced", false)
    screen.showPage(synth) { ScoreControls() }
    screen.prove(synth, score("0.5 s", "60 s", isOnTheBeat = false))
    screen.onNodeWithTag("scoreSynced").performScrollTo().performClick()
    screen.waitForIdle()
    screen.prove(synth, score("1 beat", "128 beats", isOnTheBeat = true))
  }

  @Test fun theLandscapesOwnControls() {
    screen.showPage(synth) { LandscapeControls() }
    screen.prove(synth, listOf(Dial("Reach", "landscapeReach", 0.02..1.0, "2 %", "100 %"), percent("Smooth", "landscapeSmooth")))
  }

  @Test fun theColorsFollowAPictureThatComesLater() {
    synth["colourCount"] = 2.0
    screen.showPage(synth) { ColorControls() }
    fun rows() = screen.onAllNodes(hasContentDescription("of the picture", substring = true)).fetchSemanticsNodes().size
    assertEquals("no picture yet", 0, rows())
    for (wide in listOf(30, 12)) { // two colors, the first so many of 60 points wide, and nobody tells the page
      synth.engine.setPicture(ByteArray(60 * 60 * 4) { if (it % 4 == 3 || it % 4 == (if (it / 4 % 60 < wide) 0 else 2)) -26 else 20 }, 60, 60)
      screen.mainClock.advanceTimeBy(600)
      screen.waitForIdle()
      assertEquals(listOf(wide, 60 - wide).sorted().map { it / 60.0 }, synth.colors.map { (it.share * 60).roundToInt() / 60.0 }.sorted())
      assertEquals(2, rows())
      for (one in synth.colors) screen.onNodeWithContentDescription("${one.instrument}, ${(one.share * 100).roundToInt()} % of the picture").assertExists()
    }
  }

  @Test fun eachMainColorCanBeSilenced() {
    val side = 60 // three colors, a third each
    synth.engine.setPicture(ByteArray(side * side * 4) { if (it % 4 == 3 || it % 4 == it / 4 % side / 20) -26 else 20 }, side, side)
    synth["colourCount"] = 3.0
    val colors = synth.colors
    assertEquals(3, colors.size)
    colors.forEach { assertEquals("a third of the picture", 1 / 3.0, it.share, 0.02) }
    screen.showPage(synth) { ColorControls() }
    fun swatches() = synth.colors.indices.reversed().map { place -> Toggle("${colors[place].instrument}, ${(colors[place].share * 100).roundToInt()} % of the picture", "colourOn", place) }
    screen.prove(synth, swatches() + listOf(Own("colourCount"), Dial("Octaves between colors", "colourSpread", 0.0..2.0, "0.0", "2.0"), percent("Picture in the tone", "colourTone")))
    screen.onNodeWithContentDescription("Colors: 2").performClick()
    screen.waitForIdle()
    assertEquals(2.0, synth["colourCount"], 0.0)
  }
}
