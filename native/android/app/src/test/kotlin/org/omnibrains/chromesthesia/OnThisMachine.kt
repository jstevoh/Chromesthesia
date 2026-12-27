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

  override fun start(): String? { isOn = true; return null }
  override fun stop() { isOn = false }
  override fun close() = stop()

  /** Returns the loudest sample. */
  fun play(seconds: Double): Float {
    check(isOn) { "the speakers are off" }
    val left = FloatArray(480)
    val right = FloatArray(480)
    var peak = 0f
    repeat((seconds * 100).toInt()) { engine.render(left, right); peak = maxOf(peak, left.max(), right.max()); played += 0.01 }
    return peak
  }
}

/** The app's state with the real engine and speakers that a test turns by hand. */
fun silentSynth() = Synth(ApplicationProvider.getApplicationContext<Application>(), ::SilentOutput)
val Synth.silent get() = speakers as SilentOutput

/** What the screen shows, to app/build/pictures: GitHub prints it, and people look at it. */
fun ComposeContentTestRule.picture(name: String): Bitmap {
  val shown = onRoot().captureToImage().asAndroidBitmap()
  val file = File(System.getProperty("pictures")!!, "$name.png")
  file.parentFile!!.mkdirs()
  file.outputStream().use { shown.compress(Bitmap.CompressFormat.PNG, 100, it) }
  return shown
}
