package org.omnibrains.chromesthesia

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.Line.Choice
import org.omnibrains.chromesthesia.Line.Dial
import org.omnibrains.chromesthesia.Line.Own
import org.omnibrains.chromesthesia.Line.Toggle
import org.robolectric.annotation.Config

/** SoundControls.swift, line for line. */
@RunWith(OnThisMachine::class)
@Config(sdk = [35])
class SoundPageTest {
  @get:Rule val screen = createComposeRule()

  private fun trait(name: String, part: String) = Choice(name, "voiceMappings.$part", mapOf())
  private val lines = listOf(
    Own("soundMode"), // the page changes with it
    Dial("Volume", "volume", 0.0..1.0, "0 %", "100 %"),
    Dial("Glide", "glide", 0.005..1.0, "5 ms", "1.00 s"),
    Dial("Brightness", "cutoffMod", 0.0..8000.0, "0 Hz", "8000 Hz"),
    Dial("Resonance", "qMod", 0.0..30.0, "0.0", "30.0"),
    Dial("Light needed for a note", "triggerThreshold", 0.0..1.0, "0 %", "100 %"),
    Dial("Lowest", "baseFreq", 20.0..1000.0, "20 Hz", "1000 Hz"),
    Dial("Range", "freqRange", 0.0..2000.0, "0 Hz", "2000 Hz"),
    Toggle("Keep to a scale", "isScaleLocked"),
    Choice("Scale", "scaleName", mapOf()),
    Choice("Root", "rootNoteIndex", mapOf(0 to "C", 1 to "C♯", 11 to "B"), all = 12),
    Choice("Spacing", "pitchMode", mapOf()),
    trait("Pitch", "frequency"), trait("Loudness", "amplitude"), trait("Filter", "cutoff"), trait("Resonance", "q"), trait("Left to right", "pan"),
    trait("Attack", "attack"), trait("Decay", "decay"), trait("Sustain", "sustain"), trait("Release", "release"),
    Own("voiceCount"),
    Choice("Wave", "voiceWaveShapes", mapOf()),
    Toggle("Play on change", "playOnChange"),
    Own("playOnMotion"),
    Dial("Movement needed", "motionAmount", 0.02..0.5, "2 %", "50 %"),
    Dial("Bend up and down", "motionBend", 0.0..12.0, "0.0 semitones", "12.0 semitones"),
    Dial("Lean left and right", "motionPan", 0.0..1.0, "0 %", "100 %"),
    Dial("Attack", "adsr.attack", 0.0..1.0, "0 ms", "1.00 s"),
    Dial("Release", "adsr.release", 0.0..4.0, "0 ms", "4.00 s"),
    Dial("Speed", "scanSpeed", 0.0..5.0, "0.00×", "5.00×"),
    Dial("Size", "scanScale", 0.1..3.0, "0.10×", "3.00×"),
    Toggle("On the beat", "isSequencerEnabled"),
    Dial("Tempo", "bpm", 40.0..240.0, "40 BPM", "240 BPM"),
    Own("formula.X"), Own("formula.Y"),
  )

  @Test fun everyControlMovesItsOwnNumber() {
    val synth = silentSynth()
    synth.turn("playOnMotion", true)
    screen.showPage(synth) { SoundPage() }
    screen.prove(synth, lines)
  }

  @Test fun aScoreHasNoPoints() {
    val synth = silentSynth()
    screen.showPage(synth) { SoundPage() }
    screen.onNodeWithTag("soundMode").performClick()
    screen.onNodeWithText("Score").performClick()
    assertEquals("score", synth.mode)
    // The score's own are tried in PagesTest. None of the points' (their number, paths, voices) may be left.
    val own = listOf("scoreTime", "scoreSynced", "scoreDirection", "scoreDetail", "triggerThreshold", "scoreFade", "scoreWidth", "scoreLow", "scoreOctaves", "scoreRows", "isScaleLocked", "scaleName", "rootNoteIndex")
    screen.prove(synth, listOf(Own("soundMode")) + own.map(::Own) + listOf(Dial("Volume", "volume", 0.0..1.0, "0 %", "100 %")))
  }

  @Test fun aWrongFormulaSaysWhyAndTheLastOnePlaysOn() {
    val synth = silentSynth()
    screen.showPage(synth) { SoundPage() }
    val field = screen.onNodeWithTag("formula.X").performScrollTo()
    field.performTextReplacement("w * (0.5 +")
    assertNotNull(synth.formulaTrouble[0])
    assertEquals("w * (0.5 +", synth.formulas[0])
    field.performTextReplacement("w * 0.5")
    assertNull(synth.formulaTrouble[0])
  }
}
