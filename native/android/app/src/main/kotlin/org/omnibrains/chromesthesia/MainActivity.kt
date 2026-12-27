package org.omnibrains.chromesthesia

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
  val synth: Synth by viewModels()

  override fun onCreate(savedInstanceState: Bundle?) {
    // White signs at the top and bottom of the phone: the app is always dark.
    enableEdgeToEdge(SystemBarStyle.dark(android.graphics.Color.TRANSPARENT), SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
    super.onCreate(savedInstanceState)
    setContent { MainScreen(synth) }
    if (savedInstanceState == null) open(intent) // not again when Android brings the app back
  }
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    open(intent)
  }
  /** A patch from another app: a file opened or shared to this one, or a link. */
  private fun open(intent: Intent) {
    val given = intent.patchGiven(application) ?: return
    lifecycleScope.launch { synth.trouble = synth.open(given) }
  }
  override fun onStop() {
    super.onStop()
    synth.keep()
  }
}
