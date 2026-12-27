package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.omnibrains.chromesthesia.kit.Look
import org.omnibrains.chromesthesia.kit.PictureFilter
import org.omnibrains.chromesthesia.kit.RGB
import kotlin.math.roundToInt

/** What is seen: the points' colors, how the picture is shown, and a slow drift of both. After LookControls.swift. */
@Composable
fun LookPage() {
  val synth = LocalSynth.current
  val look = synth.look
  Section("Colors of the points", footer = if (look.isAuto) "Each point has the opposite of the color under it, so that it stands out." else null) {
    Segments("Colors", listOf("Palette", "From the picture"), if (look.isAuto) 1 else 0, "colors") { synth.look = look.copy(isAuto = it == 1) }
    if (!look.isAuto) {
      val own = Look.offered.pictures[synth.scene.name]?.let { Look.Palette(OWN, it) }
      Tiles(listOfNotNull(own) + Look.offered.palettes) {
        val isOwn = it.name == OWN
        Tile(it.name, "palette-${it.name}", if (isOwn) look.palette == it.colours else look.paletteName == it.name, { synth.look = if (isOwn) look.suit(it.colours) else look.choose(it) }) {
          Row(Modifier.fillMaxWidth().height(12.dp).clip(CircleShape)) { for (color in it.colours) Box(Modifier.weight(1f).fillMaxHeight().background(color.color)) }
        }
      }
    }
  }
  Section("Picture", footer = "Only what you see. The points still play the picture as it is.") {
    val sample = sample(synth.scene)
    Tiles(PictureFilter.all) {
      Tile(it.name, "filter-${it.id}", look.filter == it, { synth.look = look.copy(filter = it) }) {
        val whole = Modifier.fillMaxWidth().height(44.dp).clip(RoundedCornerShape(6.dp)).blur(it.blur.dp)
        if (sample != null) Image(sample, contentDescription = null, whole, contentScale = ContentScale.Crop, colorFilter = it.colorFilter)
        else Box(whole.background(Brush.linearGradient(RAINBOW.map { color -> it.shown(color).color })))
      }
    }
  }
  Section("Points", footer = "A larger point is heard too: it plays the average of what it covers.") {
    val shows = synth.shows
    Toggle("Show the points", shows.points, Modifier.testTag("shows-points")) { synth.shows = shows.copy(points = it) }
    if (shows.points) {
      Toggle("Lines between them", shows.lines, Modifier.testTag("shows-lines")) { synth.shows = shows.copy(lines = it) }
      Toggle("Note names", shows.names, Modifier.testTag("shows-names")) { synth.shows = shows.copy(names = it) }
    }
    Dial("Size", "scanPointSize", 1.0..30.0, Said.plain)
  }
  Section(footer = "While it plays, the colors wander, and now and then the picture is shown another way.") {
    Toggle("Drift", look.drifts, Modifier.testTag("drifts")) { synth.look = look.copy(drifts = it) }
    if (look.drifts) Dial("How fast", look.drift, "${(look.drift * 100).roundToInt()} %", "drift") { synth.look = synth.look.copy(drift = it) }
  }
}

/** Side by side, as many as the page is wide for. */
@Composable
private fun <T> Tiles(all: List<T>, tile: @Composable (T) -> Unit) = BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)) {
  val across = (maxWidth / 128.dp).toInt().coerceAtLeast(2)
  Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    for (row in all.chunked(across)) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      for (one in row) Box(Modifier.weight(1f)) { tile(one) }
      repeat(across - row.size) { Spacer(Modifier.weight(1f)) }
    }
  }
}

/** Something to choose, shown and named. */
@Composable
private fun Tile(name: String, tag: String, isOn: Boolean, choose: () -> Unit, sample: @Composable () -> Unit) {
  val shape = RoundedCornerShape(10.dp)
  Column(
    Modifier.testTag(tag).fillMaxWidth().clip(shape).background(Color.White.copy(alpha = if (isOn) 0.14f else 0.05f)).border(2.dp, if (isOn) Ink.lilac else Color.Transparent, shape)
      .selectable(isOn, role = Role.RadioButton, onClick = choose).heightIn(min = 48.dp).padding(8.dp),
    Arrangement.spacedBy(6.dp),
  ) {
    sample()
    Text(name, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
  }
}

/** The middle of the picture, 240 pixels a side: six samples of a whole one would be drawn at each scroll. None of a video. */
@Composable
private fun sample(scene: Picture.Scene): ImageBitmap? {
  val assets = LocalContext.current.assets
  val small by produceState<ImageBitmap?>(null, scene) {
    value = null
    value = withContext(Dispatchers.IO) {
      Picture.of(assets, scene, tall = false)?.image?.let { image ->
        val side = minOf(image.width, image.height)
        val from = Rect((image.width - side) / 2, (image.height - side) / 2, (image.width + side) / 2, (image.height + side) / 2)
        Bitmap.createBitmap(240, 240, Bitmap.Config.ARGB_8888).also { Canvas(it).drawBitmap(image, from, Rect(0, 0, 240, 240), Paint(Paint.FILTER_BITMAP_FLAG)) }.asImageBitmap()
      }
    }
  }
  return small
}
private const val OWN = "Picture’s own"
private val RAINBOW = listOf(RGB(0.35, 0.34, 0.84), RGB(1.0, 0.18, 0.33), RGB(1.0, 0.58, 0.0), RGB(1.0, 0.8, 0.0), RGB(0.19, 0.69, 0.78))

/** Its colors as Android counts them, 0 to 255; null for the picture as it is. The blur is a thing of its own. */
internal val PictureFilter.matrix: FloatArray? get() {
  if (this == PictureFilter.plain) return null
  val (rows, add) = colours
  return FloatArray(20) { at -> val (row, col) = at / 5 to at % 5; (when { row == 3 -> if (col == 3) 1.0 else 0.0; col < 3 -> rows[row][col]; col == 3 -> 0.0; else -> add[row] * 255 }).toFloat() }
}
internal val PictureFilter.colorFilter: ColorFilter? get() = matrix?.let { ColorFilter.colorMatrix(ColorMatrix(it)) }
