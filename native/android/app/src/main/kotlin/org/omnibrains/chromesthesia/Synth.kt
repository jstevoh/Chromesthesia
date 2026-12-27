package org.omnibrains.chromesthesia

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.omnibrains.chromesthesia.kit.Engine

/** What the screens show and change: the engine, the speakers and the picture. It outlives a screen that is made anew. */
class Synth(app: Application, output: (Engine) -> Output) : AndroidViewModel(app) {
  /** The one Android makes for the screen. */
  constructor(app: Application) : this(app, ::Speakers)

  val engine = Engine(48_000.0)
  val speakers = output(engine)
  var isPlaying by mutableStateOf(false)
    private set
  /** Why there is no sound, in the system's words. */
  var trouble by mutableStateOf<String?>(null)
    private set
  private var resting: Job? = null

  init {
    // Until the kit has patches (plan/2.51.md, part f), a path of its own.
    engine.setFormula(Engine.Axis.X, "w * (0.5 + 0.42 * sin(t * 0.7 + i * 0.4))")
    engine.setFormula(Engine.Axis.Y, "h * (0.5 + 0.42 * cos(t * 0.5 + i * 0.7))")
  }

  fun togglePlay() = if (isPlaying) stop() else play()

  fun play() {
    resting?.cancel()
    trouble = speakers.start()
    if (trouble != null) return
    engine.setPlaying(true)
    isPlaying = true
  }

  /** Lets the last notes ring out, then gives the speakers back, which saves the battery. */
  fun stop() {
    engine.setPlaying(false)
    isPlaying = false
    resting?.cancel()
    resting = viewModelScope.launch { delay(2_000); speakers.stop() }
  }

  override fun onCleared() {
    speakers.close()
    engine.close()
  }
}
