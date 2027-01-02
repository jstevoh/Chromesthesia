package org.omnibrains.chromesthesia

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.omnibrains.chromesthesia.kit.Patch
import org.omnibrains.chromesthesia.kit.PatchFile
import org.omnibrains.chromesthesia.kit.grouped
import org.omnibrains.chromesthesia.kit.matches
import java.io.IOException

/** The sound that plays, by its name, with the one before and the next at hand. Its name opens all of them. */
@Composable
internal fun SoundBar(show: () -> Unit) {
  val synth = LocalSynth.current
  var saves by remember { mutableStateOf(false) }
  if (saves) SaveDialog(close = { saves = false }) { said -> synth.trouble = said.takeIf { !it.isDone }?.words }
  Row(
    Modifier.widthIn(max = 560.dp).fillMaxWidth().background(Ink.bar, CircleShape).border(1.dp, Ink.line, CircleShape).padding(horizontal = 4.dp),
    Arrangement.spacedBy(2.dp), Alignment.CenterVertically,
  ) {
    SignButton(Signs.back, "The sound before", Modifier.testTag("patch-before")) { synth.step(-1) }
    Row(
      Modifier.weight(1f).testTag("patch").clip(CircleShape).clickable(role = Role.Button, onClick = show).semantics(mergeDescendants = true) { contentDescription = "Sound: ${synth.patch.name}${if (synth.isMoved) ", changed" else ""}" }.heightIn(min = 48.dp).padding(horizontal = 8.dp),
      Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
    ) {
      Icon(Signs.note, contentDescription = null, tint = Ink.lilac)
      Column(Modifier.weight(1f, fill = false)) {
        Text(synth.patch.name, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (synth.isMoved) Text("Changed, not saved", Modifier.testTag("patch-changed"), color = Ink.quiet, maxLines = 1, style = MaterialTheme.typography.labelSmall)
        else Text("Choose a sound", color = Ink.quiet, maxLines = 1, style = MaterialTheme.typography.labelSmall)
      }
      Icon(Signs.choose, contentDescription = null, tint = Ink.lilac)
    }
    SignButton(Signs.next, "The next sound", Modifier.testTag("patch-next")) { synth.step(1) }
    // It stands out once there is something to lose.
    Box(
      Modifier.testTag("patch-save").clip(CircleShape).clickable(role = Role.Button) { saves = true }.semantics(mergeDescendants = true) { contentDescription = "Save this sound" }.heightIn(min = 48.dp).padding(horizontal = 4.dp),
      contentAlignment = Alignment.Center,
    ) {
      Text("Save", Modifier.background(if (synth.isMoved) Ink.play else Color.White.copy(alpha = 0.16f), CircleShape).padding(horizontal = 14.dp, vertical = 8.dp), color = Color.White, style = MaterialTheme.typography.labelLarge)
    }
  }
}

/** Which of them are listed. */
private enum class Shelf(val words: String) { ALL("All"), STARS("Favorites"), YOURS("Yours") }

/** What the last tap did, or why it couldn't, and how to undo it. */
internal class Told(val words: String, val isDone: Boolean = true, val undo: (() -> Told)? = null)
/** The words of whatever `act` throws are for the person. */
private fun attempt(act: () -> Told): Told = try { act() } catch (e: Exception) { Told(e.message ?: "That did not work.", isDone = false) }
private fun Synth.back(old: Patch): Told = attempt { Told("“${putBack(old).name}” is back.") }

/** As in the web app's favorites, which go by name; a person's own patch has an id. */
private fun star(patch: Patch, isYours: Boolean) = "${if (isYours) "yours" else "patch"}:${patch.id}"

/** All the sounds, ours and the person's own, to search, star, play, save, open and send. After PatchList.swift. */
@Composable
internal fun PatchPage(close: () -> Unit) = Dialog(close, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
  val synth = LocalSynth.current
  var search by rememberSaveable { mutableStateOf("") }
  var shelf by rememberSaveable { mutableStateOf(Shelf.ALL) }
  var said by remember { mutableStateOf<Told?>(null) }
  var saves by remember { mutableStateOf(false) }
  val stars = synth.stars
  fun shown(patches: List<Patch>, isYours: Boolean) = patches.filter { it.matches(search) && (shelf != Shelf.STARS || star(it, isYours) in stars) }
  val yours = shown(synth.yours, isYours = true)
  val ours = remember(search, shelf, stars) { if (shelf == Shelf.YOURS) emptyList() else Patch.grouped(shown(Patch.shipped, isYours = false)) }
  val groups = (if (yours.isEmpty()) emptyList() else listOf(Triple("Your sounds", yours, true))) + ours.map { (title, patches) -> Triple(title, patches, false) }
  val list = rememberLazyListState()
  // Opens where the one that plays is.
  LaunchedEffect(Unit) {
    var at = 0
    for ((_, patches) in groups) {
      val nth = patches.indexOfFirst { it.id == synth.patch.id }
      if (nth >= 0) { list.scrollToItem((at + nth - 1).coerceAtLeast(0)); break }
      at += patches.size + 1
    }
  }
  if (saves) SaveDialog(close = { saves = false }) { said = it }
  Column(Modifier.fillMaxSize().background(Ink.panel).safeDrawingPadding().imePadding(), horizontalAlignment = Alignment.CenterHorizontally) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
      SignButton(Signs.close, "Close", Modifier.testTag("patches-close"), press = close)
      Text("Sounds", Modifier.weight(1f).semantics { heading() }, color = Color.White, style = MaterialTheme.typography.titleLarge)
      TextButton({ saves = true }, Modifier.testTag("save")) { Text("Save") }
      ShareMenu { said = it }
      PlayButton(Modifier.padding(start = 4.dp, end = 8.dp).testTag("patches-play"), size = 48)
    }
    OutlinedTextField(
      search, { search = it }, Modifier.testTag("patch-search").widthIn(max = 640.dp).fillMaxWidth().padding(horizontal = 16.dp), singleLine = true, shape = RoundedCornerShape(24.dp),
      placeholder = { Text("Search: bells, slow, techno") },
      trailingIcon = { if (search.isNotEmpty()) SignButton(Signs.close, "Clear the search", tint = Ink.quiet) { search = "" } },
    )
    SingleChoiceSegmentedButtonRow(Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
      Shelf.entries.forEachIndexed { at, one ->
        SegmentedButton(shelf == one, { shelf = one }, SegmentedButtonDefaults.itemShape(at, Shelf.entries.size), Modifier.testTag("shelf-${one.words}"), icon = {}) { Text(one.words, maxLines = 1) }
      }
    }
    if (groups.isEmpty()) Text(
      when {
        search.isNotEmpty() -> "Nothing has “$search” in its name or its description."
        shelf == Shelf.STARS -> "No favorites yet. Tap the star beside a sound to keep it here."
        else -> "Nothing saved yet. Change a sound to your liking, then tap Save."
      },
      Modifier.testTag("patches-none").padding(32.dp), color = Ink.quiet,
    )
    LazyColumn(Modifier.testTag("patches").widthIn(max = 640.dp).weight(1f), list) {
      for ((title, patches, isYours) in groups) {
        item("title $title") { Text(title, Modifier.padding(start = 32.dp, top = 20.dp, bottom = 6.dp).semantics { heading() }, color = Ink.quiet, style = MaterialTheme.typography.titleSmall) }
        items(patches, { star(it, isYours) }) { patch -> PatchRow(patch, isYours, isStarred = star(patch, isYours) in stars) { said = it } }
      }
    }
    said?.let { now ->
      Row(Modifier.testTag("said").fillMaxWidth().background(Ink.row).padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(now.words, Modifier.weight(1f).padding(vertical = 10.dp), color = Color.White)
        now.undo?.let { undo -> TextButton({ said = undo() }, Modifier.testTag("undo")) { Text("Undo") } }
        SignButton(Signs.close, "Close the message", tint = Ink.quiet) { said = null }
      }
    }
  }
}

@Composable
private fun PatchRow(patch: Patch, isYours: Boolean, isStarred: Boolean, say: (Told?) -> Unit) {
  val synth = LocalSynth.current
  val isOn = patch.id == synth.patch.id
  Row(
    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 2.dp).clip(RoundedCornerShape(12.dp)).background(Ink.row).padding(end = 4.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Row(
      Modifier.testTag("patch-${patch.id}").weight(1f).semantics { selected = isOn }.clickable(role = Role.Button) { synth.load(patch); say(null) }.heightIn(min = 56.dp).padding(start = 16.dp, top = 8.dp, bottom = 8.dp),
      Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) {
      Column(Modifier.weight(1f)) {
        Text(patch.name, color = Color.White)
        Text(if (isOn && synth.isMoved) "Changed since it was ${if (isYours) "saved" else "opened"}" else patch.about, color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
      }
      if (isOn) Icon(Signs.chosen, contentDescription = null, tint = Ink.lilac)
    }
    SignButton(if (isStarred) Signs.star else Signs.unstarred, if (isStarred) "Not a favorite any more: ${patch.name}" else "Favorite: ${patch.name}", Modifier.testTag("star-${patch.id}"), tint = if (isStarred) GOLD else Ink.quiet) {
      attempt { synth.setStar(!isStarred, star(patch, isYours)); Told("") }.takeIf { !it.isDone }?.let(say)
    }
    if (isYours) YoursMenu(patch, say)
  }
}
private val GOLD = Color(1f, 0.80f, 0.25f)

/** What can be done with a sound of the person's own. */
@Composable
private fun YoursMenu(patch: Patch, say: (Told?) -> Unit) {
  val synth = LocalSynth.current
  var isOpen by remember { mutableStateOf(false) }
  var renames by remember { mutableStateOf(false) }
  Box {
    SignButton(Signs.more, "More for ${patch.name}", Modifier.testTag("more-${patch.id}"), tint = Ink.quiet) { isOpen = true }
    DropdownMenu(isOpen, onDismissRequest = { isOpen = false }, containerColor = Ink.row) {
      SendItems({ patch }, withPicture = false, close = { isOpen = false }, say)
      DropdownMenuItem({ Text("Rename") }, onClick = { isOpen = false; renames = true })
      DropdownMenuItem({ Text("Delete") }, onClick = { isOpen = false; say(attempt { synth.delete(patch); Told("Deleted “${patch.name}”.") { synth.back(patch) } }) })
    }
  }
  if (renames) NameDialog("Rename", null, patch.name, patch.name, "Rename", close = { renames = false }) { name -> say(attempt { Told("It is called “${synth.rename(patch, name).name}” now.") }) }
}

/** The sound that plays, to send, and one from elsewhere, to open. */
@Composable
private fun ShareMenu(say: (Told?) -> Unit) {
  val synth = LocalSynth.current
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var isOpen by remember { mutableStateOf(false) }
  var pastes by remember { mutableStateOf(false) }
  // Android's own chooser hands over the one file that was touched. Many apps save a patch with no kind, or as words.
  val files = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { at -> if (at != null) scope.launch { say(Told(synth.open { patchAt(context, at) })) } }
  Box {
    SignButton(Signs.share, "Share or open", Modifier.testTag("share")) { isOpen = true }
    DropdownMenu(isOpen, onDismissRequest = { isOpen = false }, containerColor = Ink.row) {
      Text("This sound", Modifier.padding(horizontal = 12.dp, vertical = 8.dp), color = Ink.quiet, style = MaterialTheme.typography.titleSmall)
      SendItems({ synth.sound }, withPicture = true, close = { isOpen = false }, say)
      Text("From elsewhere", Modifier.padding(horizontal = 12.dp, vertical = 8.dp), color = Ink.quiet, style = MaterialTheme.typography.titleSmall)
      DropdownMenuItem({ Text("Open a file") }, onClick = { isOpen = false; files.launch(arrayOf("application/json", "text/*", "application/octet-stream")) })
      DropdownMenuItem({ Text("Open a link") }, onClick = { isOpen = false; pastes = true })
    }
  }
  if (pastes) NameDialog("Open a link", null, "", "Paste the link here", "Open", close = { pastes = false }) { link -> scope.launch { say(Told(synth.open { PatchFile.fromLink(link) })) } }
}

/** The ways out for a sound. */
@Composable
private fun SendItems(patch: () -> Patch, withPicture: Boolean, close: () -> Unit, say: (Told?) -> Unit) {
  val synth = LocalSynth.current
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  fun file(picture: Boolean) {
    close()
    val now = patch()
    scope.launch {
      try {
        context.startActivity(withContext(Dispatchers.IO) { Sending.file(context, now, if (picture) Picture.of(context.assets, synth.scene, synth.shape < 1)?.image else null) })
      } catch (e: IOException) { say(Told("The file could not be written: ${e.message}", isDone = false)) }
    }
  }
  DropdownMenuItem({ Text("Share a link") }, onClick = { close(); Sending.link(patch())?.let(context::startActivity) ?: say(Told("This sound is too large for a link. Share it as a file.", isDone = false)) })
  DropdownMenuItem({ Text("Share a file") }, onClick = { file(picture = false) })
  if (withPicture && (synth.scene is Picture.Photo || synth.scene is Picture.Demo)) DropdownMenuItem({ Text("Share a file with the picture") }, onClick = { file(picture = true) })
}

/** Asks for a name and saves the sound as it is now. */
@Composable
private fun SaveDialog(close: () -> Unit, say: (Told) -> Unit) {
  val synth = LocalSynth.current
  NameDialog("Save this sound", "Every control as it is now. A sound of yours with the same name is replaced.", if (synth.isYours) synth.patch.name else "", synth.nextName, "Save", close) { name ->
    say(attempt {
      val now = synth.save(name)
      Told("${if (now.replaced == null) "Saved" else "Replaced"} “${now.saved.name}”.", undo = now.replaced?.let { old -> { synth.back(old) } })
    })
  }
}

/** One line to type. What stands there when it is empty is what an empty one means. */
@Composable
internal fun NameDialog(title: String, about: String?, start: String, empty: String, does: String, close: () -> Unit, act: (String) -> Unit) {
  var typed by rememberSaveable { mutableStateOf(start) }
  fun go() { close(); act(typed) }
  AlertDialog(
    onDismissRequest = close, modifier = Modifier.padding(horizontal = 24.dp), containerColor = Ink.row,
    // At the width Android would choose, a field to type in is measured without end in the screen tests; at its own it comes to rest.
    properties = DialogProperties(usePlatformDefaultWidth = false),
    title = { Text(title) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        about?.let { Text(it) }
        OutlinedTextField(typed, { typed = it }, Modifier.testTag("name").fillMaxWidth(), singleLine = true, placeholder = { Text(empty) }, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions { go() })
      }
    },
    confirmButton = { TextButton(::go, Modifier.testTag("name-done")) { Text(does) } },
    dismissButton = { TextButton(close) { Text("Cancel") } },
  )
}
