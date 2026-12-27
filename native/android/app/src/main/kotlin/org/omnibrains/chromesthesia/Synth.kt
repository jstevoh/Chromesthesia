package org.omnibrains.chromesthesia

import android.app.Application
import android.content.Context
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Rect
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.omnibrains.chromesthesia.kit.EffectSlot
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.Look
import org.omnibrains.chromesthesia.kit.Parameter
import org.omnibrains.chromesthesia.kit.PointArt
import org.omnibrains.chromesthesia.kit.PointStyle
import org.omnibrains.chromesthesia.kit.RGB
import org.omnibrains.chromesthesia.kit.ScanPoint
import org.omnibrains.chromesthesia.kit.choose
import org.omnibrains.chromesthesia.kit.colourCircle
import org.omnibrains.chromesthesia.kit.legend
import java.nio.ByteBuffer
import kotlin.math.roundToInt
import kotlin.random.Random

/**
 * What is playing: the engine, the speakers and the picture. The one place the screens change any of them, and
 * it outlives a screen that is made anew. All of it belongs to the main thread.
 */
class Synth(app: Application, output: (Engine) -> Output, ports: (Context) -> MidiPorts) : AndroidViewModel(app) {
  /** The one Android makes for the screen. */
  constructor(app: Application) : this(app, ::Speakers, ::AndroidMidiPorts)

  val engine = Engine(48_000.0)
  val speakers = output(engine)
  val visit = FirstVisit(app)
  var isPlaying by mutableStateOf(false)
    private set
  /** Something for the person to read: why there is no sound, or what couldn't be opened. */
  var trouble by mutableStateOf<String?>(null)
  private var resting: Job? = null
  /** A call or pulled headphones stop it at once: there are no last notes to wait for. */
  private val manners = Manners(app) { if (isPlaying) { stop(); resting?.cancel(); recorder.playingStopped(); rest() } }
  /** Counts changes to the engine's numbers, so that whatever showed one of them is drawn again. */
  private var changes by mutableIntStateOf(0)

  // Playing

  fun togglePlay() = if (isPlaying) stop() else play()

  fun play() {
    resting?.cancel()
    trouble = if (manners.begin()) null else "The phone is in use for a call. Press Play again afterwards."
    if (trouble != null) return
    trouble = speakers.start()?.let { "The sound could not start: $it" }
    if (trouble != null) return manners.end()
    engine.setPlaying(true)
    isPlaying = true
    visit.played()
    drifting?.cancel()
    drifting = viewModelScope.launch { while (true) { delay((Look.DRIFT_SECONDS * 1000).toLong()); if (look.drifts) driftOn() } }
    PlayingService.begin(getApplication(), scene.name, ::stop)
  }

  /** Lets the last notes ring out, then gives the speakers back, which saves the battery. */
  fun stop() {
    engine.setPlaying(false)
    isPlaying = false
    drifting?.cancel()
    resting?.cancel()
    resting = viewModelScope.launch { delay(2_000); recorder.playingStopped(); rest() }
  }

  private fun rest() {
    speakers.stop()
    midi.rest()
    manners.end()
    PlayingService.end(getApplication())
  }

  // The engine's numbers, by their names in a saved patch

  /** For the `nth` voice or slider, or the first of all of them. */
  operator fun get(key: String, nth: Int? = null): Double {
    changes // read, so that the reader is drawn again
    return engine[Parameter.named(key), nth ?: 0]
  }
  /** For the `nth` alone, or for every voice at once where each has its own. */
  operator fun set(key: String, nth: Int? = null, value: Double) {
    val parameter = Parameter.named(key)
    engine.together { for (place in nth?.let { it..it } ?: 0..<parameter.count) engine[parameter, place] = value }
    changes++
  }
  fun isOn(key: String, nth: Int? = null) = get(key, nth) >= 0.5
  fun turn(key: String, on: Boolean, nth: Int? = null) = set(key, nth, if (on) 1.0 else 0.0)
  /** What is chosen, by its name in a patch. */
  fun chosen(key: String, nth: Int? = null) = Parameter.named(key).choices.getOrElse(get(key, nth).toInt()) { "" }

  /** Another effect in a slot, its sliders where they usually are. */
  fun choose(effect: Int, slot: EffectSlot) { engine.choose(effect, slot); changes++ }
  /** The drone, or off with its sequencer. */
  fun turnDrone(on: Boolean) {
    engine.together { for (key in if (on) listOf("isDroneEnabled") else listOf("isDroneEnabled", "isDroneSequencerEnabled")) engine[Parameter.named(key)] = if (on) 1.0 else 0.0 }
    changes++
  }
  /** What the sequencer's four voices are called; a patch names them (2.51f). */
  val voiceNames = List(4) { "Voice ${it + 1}" }
  /** The engine has changed its own steps, as it does in Generative mode. */
  fun followSteps() { changes++ }
  /** The picture's main colors, as the engine found them. */
  val colors get() = run { changes; scene; engine.colors() }

  /** The two paths as typed, also one that doesn't work yet: `formulaTrouble` says why, and the one before plays on. */
  val formulas = mutableStateListOf("", "")
  /** The two that play. */
  internal val paths = mutableMapOf<Engine.Axis, String>()
  val formulaTrouble = mutableStateListOf<String?>(null, null)
  fun setFormula(axis: Engine.Axis, text: String) {
    formulas[axis.ordinal] = text
    formulaTrouble[axis.ordinal] = engine.setFormula(axis, text)
    if (formulaTrouble[axis.ordinal] == null) paths[axis] = text
  }

  init {
    // Until the kit has patches (2.51f), a path of its own.
    setFormula(Engine.Axis.X, "w * (0.5 + 0.42 * sin(t * 0.7 + i * 0.4))")
    setFormula(Engine.Axis.Y, "h * (0.5 + 0.42 * cos(t * 0.5 + i * 0.7))")
  }

  // What is seen

  /** What makes the sound from the picture: "points", "landscape", "score" or "colour". */
  val mode get() = chosen("soundMode")
  val legend get() = run { changes; engine.legend() }
  val colourCircle get() = run { changes; engine.colourCircle() }
  /** Whether the points sound at all, or only the drone. */
  val playsPoints get() = isOn("isSynthMatrixEnabled")

  var scene by mutableStateOf<Picture.Scene>(Picture.demos.first())
    private set
  /** The points' colors and the picture's filter; a patch keeps them. */
  var look by mutableStateOf(Look().suit(Look.offered.pictures[Picture.demos.first().name] ?: Look.offered.start))
  /** What is drawn of the points: this phone's choice, not a patch's. */
  data class Shows(val points: Boolean = true, val lines: Boolean = true, val names: Boolean = true)
  private val kept = app.getSharedPreferences("shows", Context.MODE_PRIVATE)
  private var showsNow by mutableStateOf(Shows(kept.getBoolean("points", true), kept.getBoolean("lines", true), kept.getBoolean("names", true)))
  var shows: Shows
    get() = showsNow
    set(next) {
      showsNow = next
      kept.edit().putBoolean("points", next.points).putBoolean("lines", next.lines).putBoolean("names", next.names).apply()
    }
  fun style(calm: Boolean) = PointStyle(look, engine[Parameter.named("scanPointSize")]).copy(points = shows.points, lines = shows.lines, names = shows.names, calm = calm)
  /** The picture's width on the screen over its height. */
  internal var shape = 1f
  /** What stands on the picture, by name, where no note's name may be written. */
  internal val clear = mutableStateMapOf<String, Rect>()

  /** The picture as the engine has it, Picture.WIDTH by HEIGHT, four bytes each. */
  internal var seen: ByteBuffer? = null
  private val read = FloatArray(Parameter.POINTS * 4)
  /** The points as last scanned, those that show. */
  fun scan(): List<ScanPoint> = scan(engine, seen, read)
  /** The points as they are now, for a film. */
  internal fun shot() = Shot(speakers.played, scan(), engine.playhead, style(calm = false), scene, look.filter)
  /** What an engine shows, its colors from these pixels. `read` is any room for it to read into. */
  internal fun scan(engine: Engine, seen: ByteBuffer?, read: FloatArray): List<ScanPoint> {
    engine.read(read)
    val isLandscape = engine[Parameter.named("soundMode")].toInt() == landscape
    return (0..<Parameter.POINTS).filter { read[it * 4 + 3] != 0f }.map { nth ->
      val (x, y, hertz) = List(3) { read[nth * 4 + it].toDouble() }
      val loop = if (isLandscape && hertz > 0) engine.loop(nth).toList().chunked(2) { (x, y) -> PointArt.Point(x.toDouble(), y.toDouble()) } else emptyList()
      ScanPoint(nth, x, y, hertz.takeIf { it > 0 }, seen?.let { under(it, x, y) }, loop)
    }
  }
  private val landscape = Parameter.named("soundMode").choices.indexOf("landscape")
  private fun under(seen: ByteBuffer, x: Double, y: Double): RGB {
    val at = 4 * ((y * Picture.HEIGHT).toInt().coerceIn(0, Picture.HEIGHT - 1) * Picture.WIDTH + (x * Picture.WIDTH).toInt().coerceIn(0, Picture.WIDTH - 1))
    val (red, green, blue) = List(3) { (seen.get(at + it).toInt() and 0xFF) / 255.0 }
    return RGB(red, green, blue)
  }

  private var drifting: Job? = null
  /** One step of the drift. As on the web, how closely the notes keep to the scale drifts with the look. */
  internal fun driftOn(chance: Random = Random) {
    look = look.driftOn(chance)
    this["quantizeAmount"] = ((this["quantizeAmount"] + chance.nextDouble(-0.025, 0.025) * look.drift) * 100).roundToInt().coerceIn(0, 100) / 100.0
  }
  /** The video that is the picture, once it can play. */
  var movie by mutableStateOf<Movie?>(null)
    internal set
  internal val muted = Movie.MutableMute()
  /** A photo is being read. */
  var isOpening by mutableStateOf(false)
    private set
  private var opening: Job? = null

  fun show(next: Picture.Scene) {
    opening?.cancel()
    isOpening = false
    scene = next
    Look.offered.pictures[next.name]?.let { look = look.suit(it) }
  }
  /** One of the phone's, a photo or a video. A later choice overtakes it. */
  fun open(photo: Uri) {
    if (getApplication<Application>().contentResolver.getType(photo)?.startsWith("video/") == true) return show(Picture.Video("Your video", photo))
    opening?.cancel()
    isOpening = true
    opening = viewModelScope.launch {
      val read = runCatching { withContext(Dispatchers.IO) { Picture.photo(getApplication<Application>().contentResolver, photo) } }
      ensureActive()
      read.onSuccess(::show).onFailure { isOpening = false; trouble = "That picture could not be opened." }
    }
  }

  // Last, for they look at all of the others.
  val midi = Midi(app, this, ports(app))
  val recorder = Recorder(app, this, viewModelScope)

  override fun onCleared() {
    recorder.close()
    rest()
    midi.close()
    speakers.close()
    engine.close()
  }
}
