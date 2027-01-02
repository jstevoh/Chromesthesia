package org.omnibrains.chromesthesia

import android.os.Handler
import android.os.Looper
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** The app as it runs, for a test that plays it. */
internal class Phone(val synth: Synth) {
  val context = InstrumentationRegistry.getInstrumentation().targetContext!!
  val main = Handler(Looper.getMainLooper())

  /** Not by the scenario's onActivity: that waits until the app has nothing to do, and while it plays it draws all the time. */
  fun <T> onMain(ask: () -> T): T = try { FutureTask(ask).also { main.post(it) }.get(20, TimeUnit.SECONDS) } catch (e: TimeoutException) {
    // Where everyone stands. Closing the app would wait for the main thread too, and nothing would ever be said.
    for ((thread, at) in Thread.getAllStackTraces()) if (at.isNotEmpty()) println("${thread.name} (${thread.state}): ${at.take(14).joinToString(" < ") { "${it.className.substringAfterLast('.')}.${it.methodName}:${it.lineNumber}" }}")
    Runtime.getRuntime().halt(3)
    throw e
  }
}

/** Opens the app and closes it again, also when the test fails: to close it waits until it has nothing to do, so it is stopped first. */
internal fun onThePhone(test: Phone.() -> Unit) = ActivityScenario.launch(MainActivity::class.java).use { app ->
  lateinit var synth: Synth
  app.onActivity { synth = it.synth }
  val phone = Phone(synth)
  try { phone.test() } catch (e: Throwable) {
    println("failed: ${e.stackTraceToString().take(3_000)}")
    throw e
  } finally {
    phone.onMain { synth.recorder.finish(); synth.recorder.cancelExport(); synth.stop() }
    Thread.sleep(3_000)
  }
}
