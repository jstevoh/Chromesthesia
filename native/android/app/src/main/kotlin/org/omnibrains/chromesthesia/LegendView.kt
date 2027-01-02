package org.omnibrains.chromesthesia

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.omnibrains.chromesthesia.kit.Legend
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/** What the sound means, on the picture while it plays. It closes to a button. */
@Composable
fun LegendView(isOpen: Boolean, modifier: Modifier = Modifier, open: (Boolean) -> Unit) {
  if (!isOpen) return SignButton(Signs.note, "Show what the sound means", modifier.background(Ink.bar, CircleShape).testTag("legend-open")) { open(true) }
  val synth = LocalSynth.current
  val legend = synth.legend
  Row(
    modifier.testTag("legend").background(Ink.bar, RoundedCornerShape(18.dp)).border(1.dp, Ink.line, RoundedCornerShape(18.dp)).padding(start = 12.dp),
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
  ) {
    if (legend.kind == Legend.Kind.WHEEL) NoteWheel(synth.colourCircle.arcs, synth.colourCircle.isEven)
    if (legend.kind == Legend.Kind.RAMP) Ramp(legend.trait)
    Column(Modifier.widthIn(max = 220.dp).weight(1f, fill = false).padding(vertical = 12.dp)) {
      Text(legend.pitch, color = Color.White, style = MaterialTheme.typography.titleSmall)
      Text(legend.loud, color = Color.White.copy(alpha = 0.8f), style = MaterialTheme.typography.bodyMedium)
    }
    SignButton(Signs.close, "Close the legend", Modifier.align(Alignment.Top).testTag("legend-close"), tint = Ink.quiet) { open(false) }
  }
}

/** The color circle as the points read it, each note on the colors that play it. */
@Composable
private fun NoteWheel(arcs: List<Legend.Arc>, isEven: Boolean) {
  val measurer = rememberTextMeasurer()
  Canvas(Modifier.padding(vertical = 8.dp).size(96.dp).semantics { contentDescription = "Color wheel of notes: ${arcs.joinToString { it.name }}" }) {
    val outer = size.width / 2
    val inner = outer * 0.54f
    fun spot(turn: Double, r: Float) = ((turn - 0.25) * 2 * PI).let { center + Offset(cos(it).toFloat() * r, sin(it).toFloat() * r) }
    val tints = 48
    for (k in 0..<tints) {
      val from = k * 360f / tints - 90
      val wide = 1.15f * 360 / tints // a little over the next one, or a hair of dark shows between them
      val slice = Path().apply {
        arcTo(Rect(center, outer), from, wide, forceMoveTo = true)
        arcTo(Rect(center, inner), from + wide, -wide, forceMoveTo = false)
        close()
      }
      drawPath(slice, paint((k + 0.5) / tints, isEven))
    }
    for (arc in arcs) {
      if (arcs.size > 1) drawLine(Ink.panel, spot(arc.from, inner), spot(arc.from, outer), 1.5.dp.toPx())
      val name = measurer.measure(arc.name, TextStyle(Color.Black, (if (arcs.size > 8) 10 else 13).sp / fontScale, FontWeight.Bold))
      drawText(name, topLeft = spot((arc.from + arc.to) / 2, outer * 0.77f) - Offset(name.size.width / 2f, name.size.height / 2f))
    }
  }
}

/** A color to paint a hue with, on the circle the points read hue on: Legend.colour in Legend.swift. */
internal fun paint(turn: Double, isEven: Boolean): Color {
  if (!isEven) { // 85 % saturation and 60 % light
    fun part(n: Double): Float { val k = (n + turn * 12) % 12; return (0.6 - 0.85 * 0.4 * max(-1.0, minOf(k - 3, 9 - k, 1.0))).toFloat() }
    return Color(part(0.0), part(8.0), part(4.0))
  }
  // OKLab, lightness 0.75 and chroma 0.15 (Ottosson 2020).
  val a = 0.15 * cos(turn * 2 * PI)
  val b = 0.15 * sin(turn * 2 * PI)
  val l = (0.75 + 0.3963377774 * a + 0.2158037573 * b).pow(3)
  val m = (0.75 - 0.1055613458 * a - 0.0638541728 * b).pow(3)
  val s = (0.75 - 0.0894841775 * a - 1.2914855480 * b).pow(3)
  fun shown(light: Double) = min(1.0, max(0.0, if (light <= 0.0031308) 12.92 * light else 1.055 * light.pow(1 / 2.4) - 0.055)).toFloat()
  return Color(
    shown(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), shown(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    shown(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
  )
}

/** Low to high along what sets the pitch. It stands upright when that is height. */
@Composable
private fun Ramp(trait: String) {
  val dark = Color(0.16f, 0.16f, 0.19f)
  val colors = when (trait) {
    "hue" -> (0..12).map { paint(it / 12.0, isEven = true) }
    "brightness", "lightness" -> listOf(Color.Black, Color.White)
    "saturation" -> listOf(Color.Gray, Ink.play)
    "height" -> listOf(Ink.lilac, dark)
    else -> listOf(dark, Ink.lilac)
  }
  val shape = RoundedCornerShape(6.dp)
  @Composable fun word(text: String) = Text(text, color = Color.White.copy(alpha = 0.8f), fontSize = 11.sp)
  if (trait == "y" || trait == "height") {
    Column(Modifier.padding(vertical = 8.dp).width(40.dp).clearAndSetSemantics {}, Arrangement.spacedBy(2.dp), Alignment.CenterHorizontally) {
      word(if (trait == "height") "high" else "low")
      Box(Modifier.size(12.dp, 60.dp).background(Brush.verticalGradient(colors), shape).border(1.dp, Color.White.copy(alpha = 0.25f), shape))
      word(if (trait == "height") "low" else "high")
    }
  } else {
    Column(Modifier.width(96.dp).clearAndSetSemantics {}, Arrangement.spacedBy(4.dp)) {
      Box(Modifier.fillMaxWidth().height(12.dp).background(Brush.horizontalGradient(colors), shape).border(1.dp, Color.White.copy(alpha = 0.25f), shape))
      Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) { word("low"); word("high") }
    }
  }
}
