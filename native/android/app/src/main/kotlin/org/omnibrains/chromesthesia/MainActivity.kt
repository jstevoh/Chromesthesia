package org.omnibrains.chromesthesia

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels

class MainActivity : ComponentActivity() {
  val synth: Synth by viewModels()

  override fun onCreate(savedInstanceState: Bundle?) {
    // White signs at the top and bottom of the phone: the app is always dark.
    enableEdgeToEdge(SystemBarStyle.dark(android.graphics.Color.TRANSPARENT), SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
    super.onCreate(savedInstanceState)
    setContent { MainScreen(synth) }
  }
}
