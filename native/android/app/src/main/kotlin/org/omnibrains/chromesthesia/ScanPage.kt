package org.omnibrains.chromesthesia

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PointMode
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.PathMaker
import org.omnibrains.chromesthesia.kit.ScanPath
import kotlin.math.roundToInt

/**
 * How the points move over the picture: paths to tap, each drawn, because "Trefoil Knot" says little until it is seen; one of
 * your own to make; the two equations behind it all; how fast and how large. After PathControls.swift.
 */
@Composable
fun ScanPage() {
  val synth = LocalSynth.current
  // A score is read by a line from side to side, and has no points to move.
  if (synth.mode == "score") return Section { Text("A score is read by a line, not by points. Choose another sound mode on the Sound page to move points over the picture.", Modifier.padding(16.dp), color = Ink.quiet) }
  val book = synth.book
  val now = synth.path
  val playing = ScanPath.playing(now, book.shelf.paths)
  var showsAll by rememberSaveable { mutableStateOf(false) }
  var writes by rememberSaveable { mutableStateOf(false) }
  var isNaming by remember { mutableStateOf(false) }
  val isMade = book.maker.formulas == now

  Section("Scan path", footer = book.trouble ?: playing?.takeIf { it.about.isNotEmpty() }?.let { "${it.name}: ${it.about}" } ?: "How the points move over the picture.") {
    // Nothing else opens or closes the sliders: they stand above the equations, which would jump away while someone types.
    Opener("Make your own", "A shape and a few sliders", "path-make", book.isMaking, isOn = isMade, { PathDrawing(book.maker.formulas, it) }) {
      if (book.isMaking && isMade) book.isMaking = false
      else { book.isMaking = true; synth.play(book.maker.formulas) }
    }
    if (book.isMaking) MakerControls()
    Opener("Write your own", "An equation for each direction", "path-write", writes, isOn = false, { Box(it, Alignment.Center) { Text("ƒ(t)", color = Color.White, fontFamily = FontFamily.Serif) } }) { writes = !writes }
    if (writes) {
      Formula("Across (x)", Engine.Axis.X)
      Formula("Down (y)", Engine.Axis.Y)
      Text(
        "t is the time and i the point’s number out of n. w and h are the picture’s width and height. Try w/2 + cos(t + i)*w*0.4",
        Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = Ink.quiet, style = MaterialTheme.typography.bodySmall,
      )
    }
    // Half a formula being typed is nothing to keep.
    if (isMade || playing == null) Action("Save this path", "path-save", isOn = synth.formulaTrouble.all { it == null }) { isNaming = true }
    if (playing?.kind == ScanPath.YOURS) Action("Delete “${playing.name}”", "path-delete") { book.delete(playing) }
    Tiles(first(now, playing), now)
    Action(if (showsAll) "Show fewer" else "Show all ${ScanPath.shipped.size + book.shelf.paths.size} paths", "path-all") { showsAll = !showsAll }
  }
  if (showsAll) for ((kind, paths) in ScanPath.grouped(book.shelf.paths)) Section(kind) { Tiles(paths, now) }
  Section("Movement") {
    Dial("Speed", "scanSpeed", 0.0..5.0, Said.times)
    Dial("Size", "scanScale", 0.1..3.0, Said.times)
    Toggle("On the beat", "isSequencerEnabled")
    Dial("Tempo", "bpm", 40.0..240.0, Said.beats)
  }
  if (isNaming) NameDialog("Save this path", "A path of yours with the same name is replaced.", "", book.shelf.nextName, "Save", { isNaming = false }) { book.save(synth.path, it) }
}

/**
 * What stands before "Show all": the patch's own path, which is the way back from trying others; the one that plays,
 * if it is none of these; the person's; and a few of ours.
 */
@Composable
private fun first(now: List<String>, playing: ScanPath?): List<ScanPath> {
  val synth = LocalSynth.current
  val own = synth.book.shelf.paths
  val its = Engine.Axis.entries.map { ScanPath.spelled(synth.patchFormula(it)) }
  val all = (listOf(ScanPath(ScanPath.playing(its, own)?.name ?: "The sound’s own", kind = "Patch", x = its[0], y = its[1])) + own + ScanPath.few).distinctBy { it.formulas }
  if (all.any { it.formulas == now }) return all
  return listOf(all[0], ScanPath(playing?.name ?: "Custom", kind = "Playing", x = now[0], y = now[1])) + all.drop(1)
}

/** A row with a small drawing that opens what belongs to it. */
@Composable
private fun Opener(name: String, about: String, tag: String, isOpen: Boolean, isOn: Boolean, drawing: @Composable (Modifier) -> Unit, press: () -> Unit) =
  Row(
    Modifier.fillMaxWidth().testTag(tag).clickable(role = Role.Button, onClick = press).semantics(mergeDescendants = true) { stateDescription = if (isOpen) "Open" else "Closed"; selected = isOn }.padding(horizontal = 16.dp, vertical = 6.dp),
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
  ) {
    drawing(Modifier.size(72.dp, 41.dp).background(Color.Black.copy(alpha = 0.35f), RoundedCornerShape(6.dp)))
    Column(Modifier.weight(1f)) {
      Text(name, color = Color.White)
      Text(about, color = Ink.quiet, style = MaterialTheme.typography.bodySmall)
    }
    Icon(if (isOpen) Signs.less else Signs.open, contentDescription = null, tint = Ink.lilac)
  }

/** The shape and its sliders. Each change plays at once. */
@Composable
private fun MakerControls() {
  val synth = LocalSynth.current
  val maker = synth.book.maker
  fun make(next: PathMaker) { synth.book.make(next); synth.play(next.formulas) }
  val shapes = PathMaker.Shape.entries
  Choice("Shape", shapes.map { it.words }, maker.shape.ordinal, Modifier.testTag("path-shape")) { make(maker.copy(shape = shapes[it])) }
  maker.shape.range?.let { range ->
    val wide = (range.last - range.first).toDouble()
    Dial(maker.shape.counts.orEmpty(), (maker.count - range.first) / wide, "${maker.count}", "path-detail") { make(maker.copy(detail = range.first + (it * wide).roundToInt())) }
  }
  @Composable
  fun part(name: String, value: Double, tag: String, least: Double = 0.0, change: (Double) -> PathMaker) =
    Dial(name, (value - least) / (1 - least), Said.percent.words(value), tag) { make(change(least + it * (1 - least))) }
  part("Width", maker.width, "path-width", 0.1) { maker.copy(width = it) }
  part("Height", maker.height, "path-height", 0.1) { maker.copy(height = it) }
  part("Spread of the points", maker.spread, "path-spread") { maker.copy(spread = it) }
  part("Wobble", maker.wobble, "path-wobble") { maker.copy(wobble = it) }
  Toggle("Backwards", maker.backwards, Modifier.testTag("path-backwards")) { make(maker.copy(backwards = it)) }
}

/** Paths to tap, as many beside each other as fit. */
@Composable
private fun Tiles(paths: List<ScanPath>, now: List<String>) = BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)) {
  val across = ((maxWidth + 8.dp) / 84.dp).toInt().coerceAtLeast(1)
  Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    for (row in paths.chunked(across)) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      for (path in row) Tile(path, path.formulas == now, Modifier.weight(1f))
      repeat(across - row.size) { Spacer(Modifier.weight(1f)) }
    }
  }
}

@Composable
private fun Tile(path: ScanPath, isOn: Boolean, modifier: Modifier) {
  val synth = LocalSynth.current
  val shape = RoundedCornerShape(10.dp)
  Column(
    modifier.testTag("path-${path.name}").clip(shape).background(Color.White.copy(alpha = if (isOn) 0.14f else 0.05f)).border(2.dp, if (isOn) Ink.lilac else Color.Transparent, shape)
      .clickable(role = Role.Button, onClickLabel = "Move the points this way") {
        // One that came out of the maker goes back there, with its sliders as they were.
        path.maker?.takeIf { it.formulas == path.formulas }?.let(synth.book::make)
        synth.play(path.formulas)
      }.semantics(mergeDescendants = true) { selected = isOn; contentDescription = if (path.about.isEmpty()) path.name else "${path.name}: ${path.about}" }.padding(6.dp),
    Arrangement.spacedBy(4.dp),
  ) {
    PathDrawing(path.formulas, Modifier.fillMaxWidth().aspectRatio(16 / 9f))
    // Closer letters: on a tablet "Kaleidoscope" ran over, and broke before its last two.
    Text(path.name, Modifier.fillMaxWidth(), color = Color.White, textAlign = TextAlign.Center, minLines = 2, maxLines = 2, style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.sp, hyphens = Hyphens.Auto))
  }
}

/** A path as it looks: sixteen points, and where each has just been. */
@Composable
internal fun PathDrawing(formulas: List<String>, modifier: Modifier) {
  val trail = remember(formulas) { ScanPath.trail(formulas) }
  Box(modifier.drawWithCache {
    val edge = 3.dp.toPx()
    // The engine holds a point that leaves the picture at its edge. Drawn there it would look like part of the shape.
    val rows = trail.map { row -> row.filter { (x, y) -> x in 0.0..1.0 && y in 0.0..1.0 }.map { (x, y) -> Offset(edge + x.toFloat() * (size.width - 2 * edge), edge + y.toFloat() * (size.height - 2 * edge)) } }
    onDrawBehind {
      rows.dropLast(1).forEachIndexed { m, row -> drawPoints(row, PointMode.Points, Ink.lilac.copy(alpha = 0.65f * (m + 1) / rows.size), 1.8.dp.toPx(), StrokeCap.Round) }
      rows.lastOrNull()?.let { drawPoints(it, PointMode.Points, Color.White, 3.4.dp.toPx(), StrokeCap.Round) }
    }
  })
}

/** One of the two formulas that lead the points. One that doesn't work says why, and the one before plays on. */
@Composable
private fun Formula(name: String, axis: Engine.Axis) {
  val synth = LocalSynth.current
  val trouble = synth.formulaTrouble[axis.ordinal]
  OutlinedTextField(
    synth.formulas[axis.ordinal], { synth.setFormula(axis, it) },
    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).testTag("formula.${axis.name}"),
    label = { Text(name) }, isError = trouble != null, supportingText = trouble?.let { { Text(it) } },
    textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace),
    // No capitals and no corrections: "sin" is not the start of a sentence.
    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = KeyboardType.Ascii),
  )
}
