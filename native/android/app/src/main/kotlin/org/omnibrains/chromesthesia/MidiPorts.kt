package org.omnibrains.chromesthesia

import android.content.Context
import android.content.pm.PackageManager
import android.media.midi.MidiDevice
import android.media.midi.MidiDeviceInfo
import android.media.midi.MidiInputPort
import android.media.midi.MidiManager
import android.media.midi.MidiReceiver
import android.os.Handler
import android.os.Looper
import org.omnibrains.chromesthesia.kit.ClockLine
import org.omnibrains.chromesthesia.kit.MidiStream

/**
 * What is plugged in, by its name: it may be unplugged and come back. A test has ports of its own. All of it belongs to
 * the main thread, and so do the calls back, but for `send` and `onClock`.
 */
interface MidiPorts : AutoCloseable {
  data class Message(val status: Int, val a: Int, val b: Int, val from: String)

  /** Devices that play or turn something, and devices that take notes. */
  val inputs: List<String>
  val outputs: List<String>
  /** Whether other apps find this one among their MIDI devices. They are chosen as APPS, and what they send is from APPS. */
  val reachesApps: Boolean
  /** Whether the device that was chosen takes notes now. */
  val isSending: Boolean
  var onChange: () -> Unit
  var onMessage: (Message) -> Unit
  /** The same for a clock's messages, ClockLine.MESSAGES, each for this moment of System.nanoTime. On any thread, for they come 24 to a beat and don't wait. */
  var onClock: (Message, at: Long) -> Unit
  /** Starts to look and listen. */
  fun open()
  /** Where the notes go from now on, or nowhere. */
  fun choose(output: String?)
  /** One message, to be heard at this moment of System.nanoTime. On any thread. */
  fun send(bytes: ByteArray, at: Long)

  companion object { const val APPS = "Other apps" }
}

/** Android's. A keyboard on a USB cable is there by itself; one on Bluetooth once a settings app has connected it. */
class AndroidMidiPorts(context: Context) : MidiPorts {
  private val manager = if (context.packageManager.hasSystemFeature(PackageManager.FEATURE_MIDI)) context.getSystemService(MidiManager::class.java) else null
  private val main = Handler(Looper.getMainLooper())
  private val all = linkedMapOf<Int, MidiDeviceInfo>()
  private val opened = mutableMapOf<Int, MidiDevice>()
  private var chosen: String? = null
  private var port: Pair<Int, MidiInputPort>? = null
  @Volatile private var out: MidiInputPort? = null // the same, for the thread that sends

  override var onChange: () -> Unit = {}
  override var onMessage: (MidiPorts.Message) -> Unit = {}
  @Volatile override var onClock: (MidiPorts.Message, Long) -> Unit = { _, _ -> }
  // Android names a device's holes from the device's side: what it takes in is its input port.
  override val inputs get() = all.values.filter { it.outputPortCount > 0 }.map(::name).distinct()
  override val outputs get() = all.values.filter { it.inputPortCount > 0 }.map(::name).distinct()
  override val reachesApps get() = manager != null
  @Volatile private var isForApps = false
  override val isSending get() = port != null || isForApps

  private fun name(of: MidiDeviceInfo): String = of.properties.getString(MidiDeviceInfo.PROPERTY_NAME) ?: of.properties.getString(MidiDeviceInfo.PROPERTY_PRODUCT) ?: "MIDI"

  private val watch = object : MidiManager.DeviceCallback() {
    override fun onDeviceAdded(device: MidiDeviceInfo) = add(device)
    override fun onDeviceRemoved(device: MidiDeviceInfo) {
      all.remove(device.id)
      if (port?.first == device.id) leave()
      opened.remove(device.id)?.close()
      onChange()
    }
  }

  // The calls that replaced these two in Android 13 tell of MIDI 2.0's devices apart from the others. These two still tell of all that speak 1.0.
  @Suppress("DEPRECATION")
  override fun open() {
    val manager = manager ?: return
    AppsMidi.ear = ear
    manager.registerDeviceCallback(watch, main)
    manager.devices.forEach(::add)
  }

  private fun add(device: MidiDeviceInfo) {
    if (isOurs(device) || all.put(device.id, device) != null) return
    // Android's answer comes later, on the main thread. A device that another app holds for itself gives none.
    manager?.openDevice(device, { its ->
      if (its == null) return@openDevice
      if (device.id !in all) return@openDevice its.close()
      opened[device.id] = its
      for (nth in 0..<device.outputPortCount) its.openOutputPort(nth)?.connect(listener(name(device)))
      reach()
    }, main)
    onChange()
  }
  private fun listener(from: String) = object : MidiReceiver() {
    private var at = 0L
    private val stream = MidiStream { status, a, b ->
      val message = MidiPorts.Message(status, a, b, from)
      if (status in ClockLine.MESSAGES) onClock(message, at) else main.post { onMessage(message) }
    }
    override fun onSend(bytes: ByteArray, offset: Int, count: Int, timestamp: Long) {
      at = if (timestamp > 0) timestamp else System.nanoTime() // 0 is "now"
      stream.take(bytes, offset, count)
    }
  }

  private val ear = listener(MidiPorts.APPS)

  override fun choose(output: String?) {
    chosen = output
    isForApps = output == MidiPorts.APPS && manager != null
    if (port?.let { (id) -> all[id]?.let(::name) } != output) leave()
    reach()
  }
  /** Opens the way to the device that was chosen, once that is there. */
  private fun reach() {
    if (port != null || chosen == null || isForApps) return onChange()
    val (id, device) = opened.entries.firstOrNull { (id) -> all[id]?.let { it.inputPortCount > 0 && name(it) == chosen } == true } ?: return onChange()
    port = device.openInputPort(0)?.let { id to it }
    out = port?.second
    onChange()
  }
  private fun leave() {
    out = null
    runCatching { port?.second?.close() }
    port = null
  }
  override fun send(bytes: ByteArray, at: Long) {
    // It may be pulled out at this very moment, which Android tells by an exception.
    runCatching { if (isForApps) AppsMidi.send(bytes, at) else out?.send(bytes, 0, bytes.size, at) }
  }

  @Suppress("DEPRECATION")
  override fun close() {
    leave()
    isForApps = false
    if (AppsMidi.ear === ear) AppsMidi.ear = null
    manager?.unregisterDeviceCallback(watch)
    opened.values.forEach { runCatching { it.close() } }
    opened.clear()
    all.clear()
  }

  internal companion object {
    /** AppsMidi, which Android lists with the others. */
    fun isOurs(device: MidiDeviceInfo) = device.type == MidiDeviceInfo.TYPE_VIRTUAL && device.properties.getString(MidiDeviceInfo.PROPERTY_PRODUCT) == "Chromesthesia"
  }
}
