package org.omnibrains.chromesthesia

import android.app.Application
import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.MediaStore
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.FileProvider
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.FilmPlace
import org.omnibrains.chromesthesia.kit.FilmPlan
import org.omnibrains.chromesthesia.kit.Parameter
import org.omnibrains.chromesthesia.kit.PictureFilter
import org.omnibrains.chromesthesia.kit.Wav
import org.omnibrains.chromesthesia.kit.fade
import org.omnibrains.chromesthesia.kit.twin
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Makes files of the sound, and films of the picture with its points: while it is played, or by itself and faster. The
 * files stay in the app until the person deletes them. What is seen here belongs to the main thread; the files are made on one of their own.
 */
class Recorder(private val app: Application, private val synth: Synth, private val scope: CoroutineScope) {
  enum class Kind(val words: String) { SOUND("Sound"), FILM("Video") }
  data class Take(val file: File, val seconds: Double, val bytes: Long) {
    val isFilm get() = file.extension == "mp4"
    val mime get() = if (isFilm) "video/mp4" else "audio/wav"
  }

  var takes by mutableStateOf(emptyList<Take>())
    private set
  /** A recording is being made, and its seconds so far: 0 until the speakers begin. */
  var isRecording by mutableStateOf(false)
    private set
  var seconds by mutableDoubleStateOf(0.0)
    private set
  /** How far an export is, 0 to 1, and the seconds it has left once that can be told. Null when none is made. */
  var done by mutableStateOf<Double?>(null)
    private set
  var left by mutableStateOf<Double?>(null)
    private set
  /** Bytes free, when that was last looked at. */
  var room by mutableStateOf(Long.MAX_VALUE)
    private set
  /** While the last of a recording is written. */
  var isFinishing by mutableStateOf(false)
    private set
  var trouble by mutableStateOf<String?>(null)
  val isBusy get() = isRecording || isFinishing || done != null

  internal val folder = File(app.filesDir, "Recordings") // left out of the backup by name: res/xml/backup.xml
  /** The file being made, which is not in the list yet. */
  private var current: File? = null
  private val thread = Executors.newSingleThreadExecutor { Thread(it, "recording") }
  private val desk = thread.asCoroutineDispatcher()
  private var work: Job? = null
  private var shots: Channel<Shot>? = null
  @Volatile private var wantsMore = false

  /** A picture that moves, its newest frame, for a film being made. Whoever shows one gives it here when `wantsFrames` says so. */
  private val frame = AtomicReference<Bitmap?>()
  /** The size of the film that waits for frames. */
  internal var wantsFrames: Pair<Int, Int>? = null
    private set
  internal fun give(next: Bitmap) { frame.getAndSet(next)?.let(spare::set) }
  /** A frame that has been drawn, to be filled again: they are 8 MB each. */
  private val spare = AtomicReference<Bitmap?>()
  internal fun room(width: Int, height: Int): Bitmap = spare.getAndSet(null)?.takeIf { it.width == width && it.height == height && it.isMutable } ?: Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)

  // While it is played

  /** Plays too, when nothing does. */
  fun start(kind: Kind) {
    if (isBusy) return
    trouble = null
    val plan = FilmPlan.of(FilmPlace.SCREEN, 0, screen = synth.shape.toDouble()).takeIf { kind == Kind.FILM }
    val shots = Channel<Shot>(Channel.CONFLATED).also { shots = it }
    val file = name(kind)
    if (plan != null) wantsFrames = plan.width to plan.height
    frame.set(null)
    seconds = 0.0
    isRecording = true
    wantsMore = true
    synth.speakers.listen(true)
    if (!synth.isPlaying) synth.play()
    if (!synth.isPlaying) { // a call, say, and the screen has said so
      isRecording = false
      wantsFrames = null
      synth.speakers.listen(false)
      current = null
      return
    }
    // The points are the main thread's, so it takes them, and another draws them.
    val looking = scope.launch { while (plan != null) { shots.trySend(synth.shot()); delay(1000L / FilmPlan.FRAMES_PER_SECOND) } }
    work = scope.launch {
      try { withContext(desk) { record(file, plan, shots) } }
      catch (e: CancellationException) { throw e }
      catch (e: Exception) { trouble = words(e) }
      finally {
        looking.cancel()
        if (!isClosed) synth.speakers.listen(false)
        wantsFrames = null
        isRecording = false
        isFinishing = false
        current = null
      }
      look()
    }
  }

  private suspend fun record(file: File, plan: FilmPlan?, shots: Channel<Shot>) {
    val rate = synth.engine.sampleRate.toInt()
    var samples = 0L
    val art = plan?.let { FilmArt(app, it.width, it.height) }
    val film = plan?.let { FilmFile(file, rate, it.width, it.height, it.pictureRate) }
    val take = film ?: SoundFile(file, rate)
    var ground: Triple<Picture.Scene, PictureFilter, Bitmap?>? = null
    val sound = FloatArray(rate / 5 * 2)
    // No more than a second of it, and then a picture: where sound comes faster than it is written, no picture would ever have its turn, nor would the end.
    fun hear(most: Int = rate) {
      val from = samples
      while (samples - from < most) {
        val count = synth.speakers.take(sound)
        if (count < 0) throw IOException("This phone could not keep up, so the recording ends here.")
        if (count == 0) return
        take.hear(sound, count)
        samples += count
      }
    }
    fun show(shot: Shot) {
      val from = synth.speakers.heardFrom ?: return
      if (shot.at < from) return
      // The picture once, and again when another is chosen or its filter; one that moves whenever a frame has come.
      val filter = shot.filter
      val moved = frame.getAndSet(null)
      if (moved != null) { art!!.show(moved, filter); spare.set(moved) } else if (ground?.first != shot.scene || ground?.second != filter) {
        val still = ground?.takeIf { it.first == shot.scene }?.third ?: Picture.of(app.assets, shot.scene, plan!!.shape < 1)?.image
        ground = Triple(shot.scene, filter, still)
        still?.let { art!!.show(it, filter) }
      }
      film!!.show(art!!.draw(shot, shot.at - from), shot.at - from)
    }
    try {
      while (wantsMore) {
        val shot = withTimeoutOrNull(20) { shots.receive() }
        hear()
        shot?.let(::show)
        seconds = samples.toDouble() / rate
      }
      synth.speakers.listen(false) // it ends when it was told to, not when all that is played after that is written
      hear(most = Int.MAX_VALUE)
      if (film?.count == 0) shots.tryReceive().getOrNull()?.let(::show)
    } finally {
      try { take.close() } finally { if (samples == 0L || film?.count == 0) file.delete() }
    }
    if (samples == 0L || film?.count == 0) throw IOException("Nothing was played, so nothing was recorded.")
  }

  /** What was recorded so far is the file. */
  fun finish() {
    if (!isRecording || isFinishing) return
    isFinishing = true
    wantsMore = false
  }
  /** The last notes have rung out, in the recording too. */
  internal fun playingStopped() = finish()

  // Without waiting

  /** The camera is recorded while it plays, and a video needs to have been opened. */
  val canExport get() = when (synth.scene) { is Picture.Camera -> false; is Picture.Film -> synth.movie != null; else -> true }

  /** This sound from its start, for so long, with the picture where there is a plan. On an engine of its own, so that the one that plays goes on. */
  fun export(seconds: Int, plan: FilmPlan? = null) {
    if (isBusy || !canExport) return
    trouble = null
    val file = name(if (plan == null) Kind.SOUND else Kind.FILM)
    val engine = synth.engine.twin(synth.paths)
    val style = synth.style(calm = false)
    val scene = synth.scene
    val filter = synth.look.filter
    val shape = plan?.shape?.toFloat() ?: synth.shape
    val loop = synth.movie?.loop
    val isHeard = synth.movie?.run { hasSound && !isMuted } == true
    if (isHeard) engine.setInput(1.0, synth.videoSwitches.isThroughEffects)
    done = 0.0
    left = null
    work = scope.launch {
      try {
        val made = plan?.fits(room) ?: seconds
        withContext(desk) { engine.use {
          val art = plan?.let { FilmArt(app, it.width, it.height) }
          val read = FloatArray(Parameter.POINTS * 4)
          fun draw(at: Double, seen: ByteBuffer) = art?.draw(Shot(at, synth.scan(engine, seen, read), engine.playhead, style, scene, filter), at)
          // The points see what the film shows.
          if (scene is Picture.Film) {
            // For the sound alone its frames are as small as the points read them.
            val (wide, high) = plan?.run { width to height } ?: if (shape < 1) Picture.HEIGHT to (Picture.HEIGHT / shape).toInt() else (Picture.HEIGHT * shape).toInt() to Picture.HEIGHT
            MovieScene(app, scene, loop!!, wide, high, engine, isHeard).use { movie ->
              write(file, engine, made, plan, before = { at, long -> if (movie.give(at, long)) art?.show(movie.frame, filter) }) { at -> draw(at, movie.seen) }
            }
          } else {
            val picture = Picture.of(app.assets, scene, shape < 1)!!
            val seen = picture.giveTo(engine, shape)
            art?.show(picture.image, filter)
            write(file, engine, made, plan) { at -> draw(at, seen) }
          }
        } }
        if (made < seconds) trouble = "This phone ran out of room, so the video is ${clock(made.toDouble())} long. Make room and export it again for the rest."
      } catch (e: CancellationException) {
        file.delete()
        throw e
      } catch (e: Exception) {
        file.delete()
        trouble = words(e)
      } finally {
        done = null
        current = null
      }
      look()
    }
  }
  fun cancelExport() { if (done != null) work?.cancel() }

  private suspend fun write(file: File, engine: Engine, seconds: Int, plan: FilmPlan?, before: (at: Double, long: Double) -> Unit = { _, _ -> }, picture: (Double) -> Bitmap?) {
    val rate = engine.sampleRate.toInt()
    val block = rate / FilmPlan.FRAMES_PER_SECOND
    val blocks = seconds * FilmPlan.FRAMES_PER_SECOND
    val (left, right) = List(2) { FloatArray(block) }
    val both = FloatArray(block * 2)
    val film = plan?.let { FilmFile(file, rate, it.width, it.height, it.pictureRate) }
    val take = film ?: SoundFile(file, rate)
    val began = System.nanoTime()
    var drawing = 0L
    var filming = 0L
    try {
      engine.setPlaying(true)
      for (nth in 0..<blocks) {
        currentCoroutineContext().ensureActive()
        before(nth.toDouble() / FilmPlan.FRAMES_PER_SECOND, 1.0 / FilmPlan.FRAMES_PER_SECOND)
        engine.render(left, right)
        for (k in 0..<block) { both[2 * k] = left[k]; both[2 * k + 1] = right[k] }
        if (nth == blocks - 1) fade(both, block, over = rate * 3 / 100)
        take.hear(both, block)
        val at = nth.toDouble() / FilmPlan.FRAMES_PER_SECOND
        if (film != null) {
          val asked = System.nanoTime()
          val drawn = picture(at)!!
          val shown = System.nanoTime()
          film.show(drawn, at)
          drawing += shown - asked
          filming += System.nanoTime() - shown
        }
        if (nth % FilmPlan.FRAMES_PER_SECOND == 0) {
          val part = nth.toDouble() / blocks
          done = part
          if (nth > 0) this@Recorder.left = (System.nanoTime() - began) / 1e9 / part * (1 - part)
        }
      }
      if (film != null) Log.i("film", "${plan.width} x ${plan.height}: ${(System.nanoTime() - began) / 1_000_000 / blocks} ms a picture, ${drawing / 1_000_000 / blocks} to draw it, ${filming / 1_000_000 / blocks} to give it to the encoder")
    } finally { take.close() }
  }

  // The files

  /** Reads the list again. */
  suspend fun look() {
    val making = current
    val (found, free) = withContext(Dispatchers.IO) {
      folder.listFiles().orEmpty().filter { it.extension in listOf("wav", "mp4") && it != making }.sortedByDescending { it.lastModified() }.map { Take(it, seconds(it), it.length()) } to app.filesDir.usableSpace
    }
    takes = found
    room = free
  }
  private fun seconds(file: File): Double {
    if (file.extension == "wav") return (file.length() - Wav.HEAD).coerceAtLeast(0) / Wav.STEP / synth.engine.sampleRate
    val read = MediaMetadataRetriever()
    return try {
      read.setDataSource(file.path)
      (read.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0) / 1000
    } catch (e: RuntimeException) { 0.0 } finally { read.release() } // a file that was not finished
  }

  fun delete(take: Take) {
    if (!take.file.delete() && take.file.exists()) trouble = "It could not be deleted."
    takes = takes - take
  }

  /** For another app, which may read this one file. */
  fun address(take: Take): Uri = FileProvider.getUriForFile(app, "${app.packageName}.recordings", take.file)
  fun sending(take: Take): Intent = Intent.createChooser(Intent(Intent.ACTION_SEND).setType(take.mime).putExtra(Intent.EXTRA_STREAM, address(take)).also { it.clipData = android.content.ClipData.newRawUri(take.file.name, address(take)) }.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null)
  fun playing(take: Take): Intent = Intent(Intent.ACTION_VIEW).setDataAndType(address(take), take.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

  /** A copy among the phone's own videos or music, where its gallery or player finds it. Says where it is, or what went wrong. */
  suspend fun copyToPhone(take: Take): String = withContext(Dispatchers.IO) {
    val place = "${if (take.isFilm) "Movies" else "Music"}/Chromesthesia"
    val list = if (take.isFilm) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
    val phone = app.contentResolver
    var at: Uri? = null
    try {
      at = phone.insert(list, ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, take.file.name)
        put(MediaStore.MediaColumns.MIME_TYPE, take.mime)
        put(MediaStore.MediaColumns.RELATIVE_PATH, place)
        put(MediaStore.MediaColumns.IS_PENDING, 1)
      }) ?: throw IOException("the phone gave no place for it")
      phone.openOutputStream(at)!!.use { to -> take.file.inputStream().use { it.copyTo(to) } }
      phone.update(at, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
      "Saved in $place."
    } catch (e: Exception) {
      at?.let { phone.delete(it, null, null) }
      "It could not be saved: ${words(e)}"
    }
  }

  /** "First Light 2026-12-24 at 08.15.30.wav" */
  private fun name(kind: Kind): File {
    folder.mkdirs()
    val name = synth.patch.name.replace(Regex("[/:\\\\]"), "-").take(60)
    return File(folder, "$name ${SimpleDateFormat("yyyy-MM-dd 'at' HH.mm.ss", Locale.ROOT).format(Date())}.${if (kind == Kind.SOUND) "wav" else "mp4"}").also { current = it }
  }
  /** The system's own words, or that the disk is full, which it says in many ways. */
  private fun words(e: Exception) = if (app.filesDir.usableSpace < 20_000_000) "There is no room left on this phone." else e.message ?: "The file could not be written."

  /** The app is going: what was recorded so far is kept. */
  fun close() {
    isClosed = true
    wantsMore = false
    thread.shutdown()
    // Its engine and speakers are about to go. The system gives an app that leaves about 5 s.
    thread.awaitTermination(3, TimeUnit.SECONDS)
  }
  private var isClosed = false

  companion object {
    fun clock(seconds: Double) = seconds.toInt().let { if (it < 3600) "%d:%02d".format(it / 60, it % 60) else "%d:%02d:%02d".format(it / 3600, it / 60 % 60, it % 60) }
  }
}
