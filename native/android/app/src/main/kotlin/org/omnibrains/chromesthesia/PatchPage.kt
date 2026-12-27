package org.omnibrains.chromesthesia

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import org.omnibrains.chromesthesia.kit.Patch
import org.omnibrains.chromesthesia.kit.grouped
import org.omnibrains.chromesthesia.kit.matches

/** The sound that plays, by its name, with the one before and the next at hand. Its name opens all of them. */
@Composable
internal fun SoundBar(show: () -> Unit) {
  val synth = LocalSynth.current
  Row(
    Modifier.widthIn(max = 560.dp).fillMaxWidth().background(Ink.bar, CircleShape).border(1.dp, Ink.line, CircleShape).padding(horizontal = 4.dp),
    Arrangement.spacedBy(2.dp), Alignment.CenterVertically,
  ) {
    SignButton(Signs.back, "The sound before", Modifier.testTag("patch-before")) { synth.step(-1) }
    Row(
      Modifier.weight(1f).testTag("patch").clip(CircleShape).clickable(role = Role.Button, onClick = show).semantics(mergeDescendants = true) { contentDescription = "Sound" }.heightIn(min = 48.dp).padding(horizontal = 8.dp),
      Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
    ) {
      Icon(Signs.note, contentDescription = null, tint = Ink.lilac)
      Column(Modifier.weight(1f, fill = false)) {
        Text(synth.patch.name, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (synth.isMoved) Text("Changed", Modifier.testTag("patch-changed"), color = Ink.quiet, style = MaterialTheme.typography.labelSmall)
      }
      Icon(Signs.choose, contentDescription = null, tint = Ink.lilac)
    }
    SignButton(Signs.next, "The next sound", Modifier.testTag("patch-next")) { synth.step(1) }
  }
}

/** All the sounds, under their headings, to search and to play. After PatchList.swift; the person's own and the stars come with 2.51h. */
@Composable
internal fun PatchPage(close: () -> Unit) = Dialog(close, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
  val synth = LocalSynth.current
  var search by rememberSaveable { mutableStateOf("") }
  val groups = remember(search) { Patch.grouped(Patch.shipped.filter { it.matches(search) }) }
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
  Column(Modifier.fillMaxSize().background(Ink.panel).safeDrawingPadding().imePadding(), horizontalAlignment = Alignment.CenterHorizontally) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
      SignButton(Signs.close, "Close", Modifier.testTag("patches-close"), press = close)
      Text("Sounds", Modifier.weight(1f).semantics { heading() }, color = Color.White, style = MaterialTheme.typography.titleLarge)
      PlayButton(Modifier.padding(end = 8.dp).testTag("patches-play"), size = 48)
    }
    OutlinedTextField(
      search, { search = it }, Modifier.testTag("patch-search").widthIn(max = 640.dp).fillMaxWidth().padding(horizontal = 16.dp), singleLine = true, shape = RoundedCornerShape(24.dp),
      placeholder = { Text("Search: bells, slow, techno") },
      trailingIcon = { if (search.isNotEmpty()) SignButton(Signs.close, "Clear the search", tint = Ink.quiet) { search = "" } },
    )
    if (groups.isEmpty()) Text("Nothing has “$search” in its name or its description.", Modifier.testTag("patches-none").padding(32.dp), color = Ink.quiet)
    LazyColumn(Modifier.testTag("patches").widthIn(max = 640.dp).weight(1f), list) {
      for ((title, patches) in groups) {
        item(title) { Text(title, Modifier.padding(start = 32.dp, top = 20.dp, bottom = 6.dp).semantics { heading() }, color = Ink.quiet, style = MaterialTheme.typography.titleSmall) }
        items(patches, { it.id }) { patch -> PatchRow(patch) }
      }
    }
  }
}

@Composable
private fun PatchRow(patch: Patch) {
  val synth = LocalSynth.current
  val isOn = patch.id == synth.patch.id
  Row(
    Modifier.testTag("patch-${patch.id}").fillMaxWidth().padding(horizontal = 16.dp, vertical = 2.dp).clip(RoundedCornerShape(12.dp)).background(Ink.row).semantics { selected = isOn }
      .clickable(role = Role.Button) { synth.load(patch) }.heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp),
    Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
  ) {
    Column(Modifier.weight(1f)) {
      Text(patch.name, color = Color.White)
      Text(if (isOn && synth.isMoved) "Changed since it was opened" else patch.about, color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
    }
    if (isOn) Icon(Signs.chosen, contentDescription = null, tint = Ink.lilac)
  }
}
