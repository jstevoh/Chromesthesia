package org.omnibrains.chromesthesia

import android.animation.ValueAnimator
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import org.omnibrains.chromesthesia.kit.NamePlaces
import org.omnibrains.chromesthesia.kit.PointArt
import org.omnibrains.chromesthesia.kit.PointStyle
import org.omnibrains.chromesthesia.kit.RGB
import org.omnibrains.chromesthesia.kit.ScanPoint

/**
 * The points and the notes they play, after PointsView.swift; their shapes come from the kit, in dp. Drawn at the screen's
 * own rate while it plays, and nothing else is drawn again with it.
 */
@Composable
internal fun PointsView() {
  val synth = LocalSynth.current
  var frame by remember { mutableLongStateOf(0) }
  // Someone who turned Android's animations off gets points that stand still between four looks a second.
  val calm = !ValueAnimator.areAnimatorsEnabled()
  LaunchedEffect(synth.isPlaying, calm) { while (synth.isPlaying) { withFrameNanos { frame = it }; if (calm) delay(250) } }
  val art = remember { PointArt() }
  val measurer = rememberTextMeasurer(cacheSize = 128) // a note's name for each of ten octaves
  var corner by remember { mutableStateOf(Offset.Zero) }
  Canvas(Modifier.fillMaxSize().onPlaced { corner = it.positionInRoot() }) {
    val time = frame / 1e9 // read here, so that only this is drawn anew
    if (!synth.isPlaying) return@Canvas
    val style = synth.style(calm)
    val clear = synth.clear.values.map { at ->
      val from = (at.topLeft - corner) / density
      NamePlaces.Box(from.x - 4.0, from.y - 4.0, at.width / density + 8.0, at.height / density + 8.0)
    }
    points(art, measurer, synth.scan(), synth.engine.playhead, style, time, clear)
  }
}

/** The points, their trails and the names of their notes, on the screen or in a film. `clear` is where no name may be written. */
internal fun DrawScope.points(art: PointArt, measurer: TextMeasurer, points: List<ScanPoint>, playhead: Double?, style: PointStyle, time: Double, clear: List<NamePlaces.Box> = emptyList()) {
  val wide = size.width / density.toDouble()
  val high = size.height / density.toDouble()
  scale(density, pivot = Offset.Zero) {
    for (mark in art.marks(points, wide, high, time, style, playhead)) draw(mark)
  }
  fun words(name: String) = measurer.measure(name, TextStyle(Color.White, 11.sp / fontScale, FontWeight.SemiBold, fontFamily = FontFamily.Monospace), density = this) // its box has one height
  for ((name, box) in art.names(points, wide, high, clear, style, playhead) { words(it).size.width / density.toDouble() }) {
    val at = Offset(box.x.toFloat(), box.y.toFloat()) * density
    val its = Size(box.width.toFloat(), box.height.toFloat()) * density
    drawRoundRect(Color.Black, at, its, CornerRadius(6 * density), alpha = 0.7f)
    val said = words(name)
    drawText(said, topLeft = at + Offset((its.width - said.size.width) / 2, (its.height - said.size.height) / 2))
  }
}

private fun DrawScope.draw(mark: PointArt.Mark) {
  val color = mark.colour.color
  val alpha = mark.alpha.toFloat()
  fun at(it: PointArt.Point) = Offset(it.x.toFloat(), it.y.toFloat())
  when (val shape = mark.shape) {
    is PointArt.Shape.Line -> drawPath(
      Path().apply { shape.at.forEachIndexed { nth, it -> if (nth == 0) moveTo(it.x.toFloat(), it.y.toFloat()) else lineTo(it.x.toFloat(), it.y.toFloat()) } },
      color, alpha, Stroke(shape.width.toFloat(), join = StrokeJoin.Round),
    )
    is PointArt.Shape.Dots -> for (it in shape.at) drawCircle(color, shape.radius.toFloat(), at(it), alpha)
    is PointArt.Shape.Ring -> drawCircle(color, shape.radius.toFloat(), at(shape.at), alpha, Stroke(shape.width.toFloat()))
    is PointArt.Shape.Glow -> drawCircle(Brush.radialGradient(listOf(color, color.copy(alpha = 0f)), at(shape.at), shape.radius.toFloat()), shape.radius.toFloat(), at(shape.at), alpha)
  }
}

internal val RGB.color get() = Color(red.toFloat(), green.toFloat(), blue.toFloat())

/** The names of the notes keep off what has this: what else stands on the picture. */
@Composable
internal fun Modifier.keptClear(name: String): Modifier {
  val synth = LocalSynth.current
  DisposableEffect(name) { onDispose { synth.clear.remove(name) } }
  return onPlaced { synth.clear[name] = it.boundsInRoot() }
}
