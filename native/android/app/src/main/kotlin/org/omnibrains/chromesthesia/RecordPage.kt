package org.omnibrains.chromesthesia

import android.content.ActivityNotFoundException
import android.content.Context
import android.text.format.Formatter
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.launch
import org.omnibrains.chromesthesia.kit.FilmPlace
import org.omnibrains.chromesthesia.kit.FilmPlan
import kotlin.math.ceil

private val RED = Color(1f, 0.36f, 0.36f)

/** Opens the recordings. While one is made it is red, says how long it is, and ends it. */
@Composable
internal fun RecordButton(show: () -> Unit) {
  val recorder = LocalSynth.current.recorder
  Row(verticalAlignment = Alignment.CenterVertically) {
    if (recorder.isRecording) Text(Recorder.clock(recorder.seconds), Modifier.testTag("recorded"), color = RED, style = MaterialTheme.typography.labelLarge)
    SignButton(if (recorder.isRecording) Signs.stop else Signs.record, if (recorder.isRecording) "Stop recording" else "Record", Modifier.testTag("record"), tint = if (recorder.isRecording) RED else Color.White) {
      recorder.finish()
      show()
    }
  }
}

/** What was chosen the last time, kept on the phone. */
private class Wishes(context: Context) {
  private val kept = context.getSharedPreferences("recording", Context.MODE_PRIVATE)
  private val state = mutableStateOf(0)
  private fun <T> get(read: () -> T): T { state.value; return read() }
  private fun set(key: String, to: Int) { kept.edit().putInt(key, to).apply(); state.value++ }
  var kind: Recorder.Kind
    get() = get { Recorder.Kind.entries.getOrElse(kept.getInt("kind", 1)) { Recorder.Kind.FILM } }
    set(next) = set("kind", next.ordinal)
  var place: FilmPlace
    get() = get { FilmPlace.entries.getOrElse(kept.getInt("place", 0)) { FilmPlace.TIKTOK } }
    set(next) = set("place", next.ordinal)
  var seconds: Int
    get() = get { kept.getInt("seconds", 30) }
    set(next) = set("seconds", next)
  var in4K: Boolean
    get() = get { kept.getInt("4K", 0) == 1 }
    set(next) = set("4K", if (next) 1 else 0)
}

/** Record what is played, or export the sound without waiting, and the files made so far. After RecordView.swift. */
@Composable
internal fun RecordPage(close: () -> Unit) = Dialog(close, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
  val synth = LocalSynth.current
  val recorder = synth.recorder
  val context = LocalContext.current
  val wishes = remember { Wishes(context) }
  LaunchedEffect(recorder) { recorder.look() }
  Column(Modifier.fillMaxSize().background(Ink.panel).safeDrawingPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
      SignButton(Signs.close, "Close", Modifier.testTag("record-close"), press = close)
      Text("Record", Modifier.semantics { heading() }, color = Color.White, style = MaterialTheme.typography.titleLarge)
    }
    Column(Modifier.testTag("record-page").widthIn(max = 640.dp).verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
      val isSound = wishes.kind == Recorder.Kind.SOUND
      Section(footer = if (isSound) "The sound as a WAV file, 24 bits." else "The picture with its points and the sound, as an MP4 video.") {
        Segments("Make", Recorder.Kind.entries.map { it.words }, wishes.kind.ordinal, "kind") { if (!recorder.isBusy) wishes.kind = Recorder.Kind.entries[it] }
      }
      Section("While you play", footer = when {
        !isSound && synth.scene is Picture.Film -> "This video can only be recorded while you play. Its own sound is not in the recording yet."
        !recorder.canExport -> "The camera can only be recorded while you play."
        else -> "This page closes when it starts. The red button in the bar stops it."
      }) {
        Action(if (recorder.isFinishing) "Finishing the file" else "Start recording", "record-start", !recorder.isBusy) { recorder.start(wishes.kind); if (recorder.isRecording) close() }
      }
      if (recorder.canExport) Export(wishes, isSound)
      recorder.trouble?.let { Section { Text(it, Modifier.testTag("record-trouble").padding(16.dp), color = MaterialTheme.colorScheme.error) } }
      if (recorder.takes.isNotEmpty()) Section("Yours") { for (take in recorder.takes) TakeRow(take) }
    }
  }
}

@Composable
private fun Export(wishes: Wishes, isSound: Boolean) {
  val synth = LocalSynth.current
  val recorder = synth.recorder
  // A place may not take the length that was chosen for another.
  val lengths = if (isSound) FilmPlace.LENGTHS else wishes.place.lengths
  val length = if (isSound) FilmPlace.YOUTUBE.nearest(wishes.seconds) else wishes.place.nearest(wishes.seconds)
  val plan = FilmPlan.of(wishes.place, length, wishes.in4K, synth.shape.toDouble())
  Section("Without waiting", footer = if (isSound) "This sound from its start, made faster than it plays." else "This sound from its start, with the picture and its points. Share it from the list below when it is done.") {
    val done = recorder.done
    if (done != null) {
      Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
          LinearProgressIndicator({ done.toFloat() }, Modifier.weight(1f).semantics { contentDescription = "Export" })
          TextButton(recorder::cancelExport, Modifier.testTag("export-cancel")) { Text("Cancel") }
        }
        Text((recorder.left?.let(::left) ?: "Working out how long it takes.") + if (isSound) "" else " Stay in the app until it is done.", color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
      }
      return@Section
    }
    if (!isSound) Choice("For", FilmPlace.entries.map { it.words }, wishes.place.ordinal, Modifier.testTag("export-place")) { wishes.place = FilmPlace.entries[it] }
    Choice("Length", lengths.map(::words), lengths.indexOf(length), Modifier.testTag("export-length")) { wishes.seconds = lengths[it] }
    if (!isSound && wishes.place.takes4K) Toggle("4K", wishes.in4K, Modifier.testTag("export-4K")) { wishes.in4K = it }
    val fits = if (isSound) length else plan.fits(recorder.room)
    if (!isSound) Column(Modifier.testTag("export-about").padding(horizontal = 16.dp, vertical = 8.dp), Arrangement.spacedBy(4.dp)) {
      val context = LocalContext.current
      Text("${plan.width} × ${plan.height}, up to ${Formatter.formatShortFileSize(context, plan.bytes)}", color = Ink.quiet)
      if (fits == 0) Text("There is not enough room on this phone: ${Formatter.formatShortFileSize(context, recorder.room)} free.", color = MaterialTheme.colorScheme.error)
      else if (fits < length) Text("This phone may only have room for the first ${Recorder.clock(fits.toDouble())}.", color = MaterialTheme.colorScheme.error)
      wishes.place.remark(length)?.let { Text(it, color = Ink.quiet) }
    }
    Action("Export", "export", !recorder.isBusy && fits > 0) { recorder.export(length, plan.takeIf { !isSound }) }
  }
}

/** One of the files: a touch plays it in the phone's own player. */
@Composable
private fun TakeRow(take: Recorder.Take) {
  val synth = LocalSynth.current
  val recorder = synth.recorder
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var isOpen by remember { mutableStateOf(false) }
  var asks by remember { mutableStateOf(false) }
  var said by remember { mutableStateOf<String?>(null) }
  Row(Modifier.testTag("take").fillMaxWidth().padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
    Column(Modifier.weight(1f).clickable(onClickLabel = "Play it") {
      if (synth.isPlaying && !recorder.isRecording) synth.stop() // or both are heard
      try { context.startActivity(recorder.playing(take)) } catch (e: ActivityNotFoundException) { said = "This phone has no app that plays it. Share it to one." }
    }.heightIn(min = 56.dp).padding(vertical = 8.dp), Arrangement.Center) {
      Text(take.file.nameWithoutExtension, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
      Text("${if (take.isFilm) "Video" else "Sound"}, ${Recorder.clock(take.seconds)}, ${Formatter.formatShortFileSize(context, take.bytes)}", color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
      said?.let { Text(it, color = Ink.lilac, style = MaterialTheme.typography.bodySmall) }
    }
    SignButton(Signs.share, "Share ${take.file.name}", Modifier.testTag("take-share")) { context.startActivity(recorder.sending(take)) }
    Box {
      SignButton(Signs.more, "More for ${take.file.name}", Modifier.testTag("take-more"), tint = Ink.quiet) { isOpen = true }
      DropdownMenu(isOpen, onDismissRequest = { isOpen = false }, containerColor = Ink.row) {
        DropdownMenuItem({ Text(if (take.isFilm) "Save to the phone’s videos" else "Save to the phone’s music") }, onClick = { isOpen = false; scope.launch { said = "Saving…"; said = recorder.copyToPhone(take) } })
        DropdownMenuItem({ Text("Delete") }, onClick = { isOpen = false; asks = true })
      }
    }
  }
  if (asks) AlertDialog(
    onDismissRequest = { asks = false }, containerColor = Ink.row,
    title = { Text("Delete this recording?") }, text = { Text("“${take.file.name}” can’t be brought back.") },
    confirmButton = { TextButton({ asks = false; recorder.delete(take) }, Modifier.testTag("take-delete")) { Text("Delete", color = RED) } },
    dismissButton = { TextButton({ asks = false }) { Text("Keep") } },
  )
}

private fun words(seconds: Int) = if (seconds < 60) "$seconds seconds" else if (seconds == 60) "1 minute" else if (seconds == 3600) "1 hour" else "${seconds / 60} minutes"
private fun left(seconds: Double) = if (seconds < 60) "Less than a minute left." else "About ${words(ceil(seconds / 60).toInt() * 60)} left."
