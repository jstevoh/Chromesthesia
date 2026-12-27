package org.omnibrains.chromesthesia

import android.content.pm.PackageManager
import android.media.midi.MidiDevice
import android.media.midi.MidiManager
import android.media.midi.MidiReceiver
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.TimeUnit

/** Another app's side of the app's own MIDI device: a key goes in, and the points' notes and the clock come out. */
@RunWith(AndroidJUnit4::class)
class AppsMidiTest {
  @Suppress("DEPRECATION") // see AndroidMidiPorts
  @Test fun anotherAppPlaysItAndHearsIt() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    println("this phone has MIDI: ${context.packageManager.hasSystemFeature(PackageManager.FEATURE_MIDI)}")
    assumeTrue(context.packageManager.hasSystemFeature(PackageManager.FEATURE_MIDI))
    onThePhone {
      val manager = context.getSystemService(MidiManager::class.java)
      val its = manager.devices.single(AndroidMidiPorts::isOurs)
      assertFalse("it lists itself", onMain { "Chromesthesia" in synth.midi.inputs })
      val opening = java.util.concurrent.ArrayBlockingQueue<MidiDevice>(1)
      manager.openDevice(its, { opening.add(it) }, main)
      val device = opening.poll(10, TimeUnit.SECONDS)!!

      onMain { synth.midi.setsKey = true }
      val port = device.openInputPort(0)!!
      port.send(byteArrayOf(0x90.toByte(), 62, 100), 0, 3)
      Thread.sleep(500)
      assertEquals(2, onMain { synth.midi.key?.root })
      port.send(byteArrayOf(0x80.toByte(), 62, 0), 0, 3)

      val heard = ConcurrentLinkedQueue<Int>()
      device.openOutputPort(0)!!.connect(object : MidiReceiver() {
        override fun onSend(bytes: ByteArray, offset: Int, count: Int, timestamp: Long) { heard += bytes[offset].toInt() and 0xFF }
      })
      onMain { synth.midi.output = MidiPorts.APPS; synth.midi.channel = 0; synth.midi.sendsClock = true; synth.play() }
      Thread.sleep(3_000)
      onMain { synth.stop() }
      Thread.sleep(3_000)
      println("another app heard ${heard.groupingBy { it.toString(16) }.eachCount()}")
      assertTrue("no note", 0x90 in heard)
      assertTrue("no clock", heard.count { it == 0xF8 } > 20)
      assertEquals("not every note ended", heard.count { it == 0x90 }, heard.count { it == 0x80 })
      onMain { synth.midi.output = null; synth.midi.sendsClock = false }
      device.close()
    }
  }
}
