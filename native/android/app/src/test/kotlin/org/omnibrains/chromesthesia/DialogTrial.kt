package org.omnibrains.chromesthesia

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.util.concurrent.TimeUnit

/** Trial: which dialog comes to rest. */
@RunWith(OnThisMachine::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi")
class DialogTrial {
  @get:Rule val screen = createComposeRule()
  @Before fun soon() { Class.forName("androidx.test.espresso.IdlingPolicies").getMethod("setMasterPolicyTimeout", Long::class.javaPrimitiveType, TimeUnit::class.java).invoke(null, 6L, TimeUnit.SECONDS) }
  private fun rests(name: String, byHand: Boolean = false, content: @Composable () -> Unit) {
    if (byHand) screen.mainClock.autoAdvance = false
    val how = try { screen.setContent(content); screen.waitForIdle(); "rests" } catch (e: Throwable) { "NO: ${e.javaClass.simpleName}" }
    println("trial of 255 $name: $how")
  }
  @Test fun a() = rests("alert, words") { AlertDialog({}, { TextButton({}) { Text("Done") } }, text = { Text("Words") }) }
  @Test fun b() = rests("alert, field") { AlertDialog({}, { TextButton({}) { Text("Done") } }, text = { OutlinedTextField("", {}) }) }
  @Test fun c() = rests("dialog, field") { Dialog({}) { Surface { Column { OutlinedTextField("", {}) } } } }
  @Test fun d() = rests("alert, field, by hand", byHand = true) { AlertDialog({}, { TextButton({}) { Text("Done") } }, text = { OutlinedTextField("", {}) }) }
  @Test fun e() = rests("alert, field, own insets") { AlertDialog({}, { TextButton({}) { Text("Done") } }, text = { OutlinedTextField("", {}) }, properties = DialogProperties(decorFitsSystemWindows = false)) }
  @Test fun f() = rests("alert, field, own width") { AlertDialog({}, { TextButton({}) { Text("Done") } }, text = { OutlinedTextField("", {}) }, properties = DialogProperties(usePlatformDefaultWidth = false)) }
}
