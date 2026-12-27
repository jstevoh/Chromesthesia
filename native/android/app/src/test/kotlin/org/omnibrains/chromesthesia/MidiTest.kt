package org.omnibrains.chromesthesia

import android.os.Looper
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.omnibrains.chromesthesia.Line.Own
import org.omnibrains.chromesthesia.kit.MidiKnobs
import org.omnibrains.chromesthesia.kit.MidiTarget
import org.omnibrains.chromesthesia.kit.Parameter
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Duration

/** MIDI with a keyboard, a knob box and a synth that aren't there. */
@RunWith(OnThisMachine::class)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class MidiTest {
  @get:Rule val screen = createComposeRule()
  private val ports = PretendPorts()
  private lateinit var synth: Synth // listens from the start
  @Before fun open() { synth = silentSynth(ports) }
  private val volume = MidiTarget.all.first { it.parameter.key == "volume" }
  private fun press(tag: String) { screen.onNodeWithTag(tag).performScrollTo().performClick(); screen.waitForIdle() }
  private fun later(ms: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms))
  /** The thread that sends looks every 5 ms of true time. */
  private fun sent(): List<List<Int>> { Thread.sleep(100); return generateSequence { ports.sent.poll() }.toList() }

  @Test fun aKnobMovesItsControlOnceItIsReached() {
    synth["volume"] = 0.5
    val cc = MidiKnobs.usual.getValue(volume.id).cc
    ports.say("Knobs", 0xB0, cc, 0)
    assertEquals("it doesn't jump", 0.5, synth["volume"], 0.0)
    screen.showPage(synth) { MidiPage() }
    screen.onNodeWithText("Turn to its value").assertExists()
    ports.say("Knobs", 0xB0, cc, 64)
    ports.say("Knobs", 0xB0, cc, 127)
    assertEquals(1.0, synth["volume"], 0.0)
  }

  @Test fun aKnobIsLearnedKeptAndFreed() {
    screen.showPage(synth) { MidiPage() }
    press("knob-${volume.id}")
    assertTrue(synth.midi.isLearning(volume))
    ports.say("Knobs", 0xB4, 99, 10)
    assertEquals(99, synth.midi.knob(volume))
    val again = silentSynth()
    assertEquals("the phone keeps it", 99, again.midi.knob(volume))
    press("free-${volume.id}")
    assertEquals(null, synth.midi.knob(volume))
    press("midi-usual")
    assertEquals(MidiKnobs.usual[volume.id]?.cc, synth.midi.knob(volume))
  }

  @Test fun aKeyIsTheRootAndAChordTheScale() {
    ports.say("Keys", 0x90, 57, 100)
    later(40)
    assertEquals(9.0, synth["rootNoteIndex"], 0.0)
    assertEquals(220.0, synth["baseFreq"], 1e-6)
    assertTrue(synth.isOn("isScaleLocked"))
    ports.say("Keys", 0x80, 57, 0)
    for (key in listOf(60, 63, 67)) ports.say("Keys", 0x90, key, 100)
    later(40)
    assertEquals(0.0, synth["rootNoteIndex"], 0.0)
    val scale = Parameter.named("scaleName").choices[synth["scaleName"].toInt()]
    assertEquals(synth.midi.key!!.scale, scale)
    screen.showPage(synth) { MidiPage() }
    screen.onNodeWithTag("midi-key").assertTextContains("C $scale")
    press("midi-keys")
    ports.say("Keys", 0x90, 62, 100)
    later(40)
    assertEquals("turned off", 0.0, synth["rootNoteIndex"], 0.0)
  }

  @Test fun thePointsPlayASynthAndLeaveNoNoteOn() {
    synth.engine.setPicture(ByteArray(16 * 16 * 4) { -30 }, 16, 16)
    screen.showPage(synth) { MidiPage() }
    synth.play()
    synth.silent.play(0.3)
    assertEquals("nobody was chosen", 0, sent().size)
    screen.take("midi-output", "Synth")
    screen.take("midi-channel", "3")
    synth.silent.play(0.3)
    val first = sent()
    assertTrue("$first", first.any { it[0] == 0x92 && it[2] > 0 })
    screen.take("midi-channel", "One per point")
    synth.silent.play(0.3)
    val second = sent()
    assertTrue("$second", second.filter { it[0] and 0xF0 == 0x90 }.map { it[0] and 15 }.toSet().size > 4)
    synth.stop()
    later(3_000)
    val on = mutableSetOf<Pair<Int, Int>>()
    for ((status, a, b) in first + second + sent()) when { status and 0xF0 == 0x90 && b > 0 -> on += status and 15 to a; status and 0xF0 == 0x80 || status and 0xF0 == 0x90 -> on -= status and 15 to a }
    assertEquals("notes that would sound for ever", emptySet<Pair<Int, Int>>(), on)
  }

  @Test fun aDrumMachineLeadsAndASynthFollows() {
    screen.showPage(synth) { MidiPage() }
    screen.onNodeWithTag("midi-clock").assertDoesNotExist()
    screen.take("midi-leader", "Keys")
    fun say(status: Int, at: Long) = ports.onClock(MidiPorts.Message(status, 0, 0, "Keys"), at)
    val now = System.nanoTime()
    say(0xFA, now)
    later(100)
    assertTrue("its Start plays the app", synth.isPlaying)
    for (pulse in 0..<48) say(0xF8, now + pulse * 60_000_000_000 / 24 / 97)
    assertEquals(97.0, synth.engine.clockTempo!!, 0.5)
    later(600)
    screen.waitForIdle()
    ports.onClock(MidiPorts.Message(0xFC, 0, 0, "Knobs"), now) // not the one that leads
    later(100)
    assertTrue(synth.isPlaying)
    say(0xFC, now)
    later(100)
    assertFalse("its Stop stops it", synth.isPlaying)

    screen.take("midi-output", "Other apps")
    screen.onNodeWithTag("midi-clock").assertExists()
    screen.take("midi-leader", "Other apps") // no clock goes back to who leads
    screen.onNodeWithTag("midi-clock").assertDoesNotExist()
    screen.take("midi-leader", "Nobody")
    screen.take("midi-output", "Synth")
    screen.onNodeWithTag("midi-clock").performScrollTo().performClick()
    screen.waitForIdle()
    sent()
    synth.play()
    synth.silent.play(1.0)
    val all = sent().map { it[0] }
    assertEquals(1, all.count { it == 0xFA })
    assertTrue("${all.count { it == 0xF8 }} pulses", all.count { it == 0xF8 } > 10)
    synth.stop()
    later(3_000)
    assertEquals("it is told to stop", 1, sent().count { it[0] == 0xFC })
  }

  @Test fun anUnpluggedSynthIsStillTheOneThatWasChosen() {
    screen.showPage(synth) { MidiPage() }
    screen.take("midi-output", "Synth")
    ports.plug(emptyList())
    screen.waitForIdle()
    assertEquals("Synth", synth.midi.output)
    assertFalse(ports.isSending)
    screen.onNodeWithTag("midi-output").assert(hasStateDescription("Synth (unplugged)"))
    ports.plug(listOf("Synth"))
    screen.waitForIdle()
    screen.onNodeWithTag("midi-output").assert(hasStateDescription("Synth"))
  }

  @Test fun everyControlThatAKnobCanMoveIsThere() {
    screen.showPage(synth) { MidiPage() }
    screen.prove(synth, listOf(Own("midi-output"), Own("midi-leader"), Own("midi-keys")) + MidiTarget.all.flatMap { listOfNotNull(Own("knob-${it.id}"), Own("free-${it.id}").takeIf { _ -> it.id in MidiKnobs.usual }) } + Own("midi-usual"))
  }
}
