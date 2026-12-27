package org.omnibrains.chromesthesia

import android.app.Application
import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.ComposeContentTestRule
import androidx.compose.ui.test.onRoot
import androidx.test.core.app.ApplicationProvider
import org.omnibrains.chromesthesia.kit.Engine
import org.junit.runners.model.FrameworkMethod
import org.robolectric.RobolectricTestRunner
import org.robolectric.internal.bytecode.InstrumentationConfiguration
import java.io.File

/**
 * Robolectric loads the app's classes anew for each kind of phone it plays. The kit's stay as they are, because Java takes
 * the engine's library once only, and so do those that the kit's own functions speak of.
 */
class OnThisMachine(test: Class<*>) : RobolectricTestRunner(test) {
  override fun createClassLoaderConfig(method: FrameworkMethod): InstrumentationConfiguration =
    InstrumentationConfiguration.Builder(super.createClassLoaderConfig(method)).doNotAcquirePackage("org.omnibrains.chromesthesia.kit.").doNotAcquirePackage("kotlinx.serialization.").doNotAcquirePackage("kotlin.").build()
}

/** Speakers for a machine that has none: `play` takes the sound out of the engine, as fast as it can be made. */
class SilentOutput(private val engine: Engine) : Output {
  var isOn = false
    private set
  override var played = 0.0
    private set

  /** As if what was made so far were heard just now. */
  override val start: Double? get() = System.nanoTime() / 1e9 - played
  override fun start(): String? { isOn = true; return null }
  override fun stop() { isOn = false }
  override fun close() = stop()

  /** Returns the loudest sample. */
  fun play(seconds: Double): Float {
    check(isOn) { "the speakers are off" }
    val left = FloatArray(480)
    val right = FloatArray(480)
    var peak = 0f
    repeat((seconds * 100).toInt()) {
      engine.render(left, right)
      peak = maxOf(peak, left.max(), right.max())
      if (listens) { heardFrom = heardFrom ?: played; kept += FloatArray(960) { (if (it % 2 == 0) left else right)[it / 2] } }
      played += 0.01
    }
    return peak
  }

  @Volatile private var listens = false
  private val kept = java.util.concurrent.ConcurrentLinkedQueue<FloatArray>()
  @Volatile override var heardFrom: Double? = null
    private set
  override fun listen(on: Boolean) { if (on) { heardFrom = null; kept.clear() }; listens = on }
  override fun take(to: FloatArray): Int = kept.poll()?.let { it.copyInto(to); it.size / 2 } ?: 0
}

/** A keyboard, a knob box and a synth, as a test plugs them in. */
class PretendPorts : MidiPorts {
  override var inputs = listOf("Keys", "Knobs")
  override var outputs = listOf("Synth")
  override var onChange: () -> Unit = {}
  override var onMessage: (MidiPorts.Message) -> Unit = {}
  override var onClock: (MidiPorts.Message, Long) -> Unit = { _, _ -> }
  private var chosen: String? = null
  override val reachesApps = true
  override val isSending get() = chosen in outputs || chosen == MidiPorts.APPS
  /** What was sent: the three bytes and where to. */
  val sent = java.util.concurrent.ConcurrentLinkedQueue<List<Int>>()
  override fun open() {}
  override fun choose(output: String?) { chosen = output; onChange() }
  override fun send(bytes: ByteArray, at: Long) { sent += bytes.map { it.toInt() and 0xFF } }
  override fun close() {}

  fun say(from: String, vararg bytes: Int) = onMessage(MidiPorts.Message(bytes[0], bytes[1], bytes[2], from))
  fun plug(outputs: List<String>) { this.outputs = outputs; onChange() }
}

/** The app's state with the real engine and speakers that a test turns by hand. */
fun silentSynth(ports: PretendPorts = PretendPorts(), isFirstVisit: Boolean = false): Synth {
  val app = ApplicationProvider.getApplicationContext<Application>()
  if (!isFirstVisit) app.getSharedPreferences("visit", android.content.Context.MODE_PRIVATE).edit().putBoolean("hasPlayed", true).commit()
  // It remembers the folders of the first app that asked, and here every test is an app of its own.
  (androidx.core.content.FileProvider::class.java.getDeclaredField("sCache").apply { isAccessible = true }.get(null) as MutableMap<*, *>).clear()
  return Synth(app, ::SilentOutput) { ports }
}
val Synth.silent get() = speakers as SilentOutput

/** What the screen shows, to app/build/pictures: GitHub prints it, and people look at it. */
fun ComposeContentTestRule.picture(name: String): Bitmap {
  val shown = onRoot().captureToImage().asAndroidBitmap()
  val file = File(System.getProperty("pictures")!!, "$name.png")
  file.parentFile!!.mkdirs()
  file.outputStream().use { shown.compress(Bitmap.CompressFormat.PNG, 100, it) }
  return shown
}
