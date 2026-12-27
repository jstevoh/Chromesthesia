package org.omnibrains.chromesthesia.kit

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.sin

/** One scan point reported by the engine, ready for a screen or a film to draw. */
data class ScanPoint(
  val id: Int,
  /** Across and down the picture, 0 to 1. */
  val x: Double,
  val y: Double,
  /** Null while its voice is quiet. */
  val hertz: Double?,
  /** The picture's own colour there, whatever filter it is shown with. */
  val under: RGB? = null,
  /** In landscape mode, the loop over the picture that is its wave: places like its own. Empty in the others. */
  val loop: List<PointArt.Point> = emptyList(),
)

/** How the points are drawn. The colours come from the look; the rest is this device's choice. */
data class PointStyle(
  val palette: List<RGB> = Look.offered.start,
  /** Each point in the opposite of the colour under it. */
  val isAuto: Boolean = false,
  /** As in the patch, 1 to 30: how much of the picture one point reads. */
  val size: Double = 1.0,
  /** The points at all, the line through them, and the names of their notes. */
  val points: Boolean = true,
  val lines: Boolean = true,
  val names: Boolean = true,
  /** For someone who asked their device for less motion: no trails, and nothing that beats or turns. */
  val calm: Boolean = false,
) {
  constructor(look: Look, size: Double = 1.0) : this(
    palette = look.palette,
    isAuto = look.isAuto,
    size = size,
  )
}

/**
 * The scan points, their trails and the line through them, as shapes. The screen and a film
 * both draw these, so a film looks as the app did. After the web's src/components/ScanningVisuals.tsx.
 */
class PointArt {
  data class Point(val x: Double, val y: Double)
  data class Named(val name: String, val box: NamePlaces.Box)

  sealed interface Shape {
    data class Line(val at: List<Point>, val width: Double) : Shape
    data class Dots(val at: List<Point>, val radius: Double) : Shape
    data class Ring(val at: Point, val radius: Double, val width: Double) : Shape
    /** Full in the middle and gone at the edge. */
    data class Glow(val at: Point, val radius: Double) : Shape
  }

  data class Mark(val shape: Shape, val colour: RGB, val alpha: Double)

  /** What was drawn a moment ago, to leave behind: when, and the points that sounded, by colour. */
  private data class DotGroup(val colour: RGB, val places: MutableList<Point>)
  private data class Snapshot(val at: Double, val dots: List<DotGroup>)

  private val past = mutableListOf<Snapshot>()
  private val places = NamePlaces()

  /**
   * The notes' names and the boxes they stand in, each beside its point. `clear` is what must not be
   * covered, and `measure` how wide a name is written. They keep off the line that a score is read by.
   */
  fun names(
    points: List<ScanPoint>,
    width: Double,
    height: Double,
    clear: List<NamePlaces.Box> = emptyList(),
    style: PointStyle,
    playhead: Double? = null,
    measure: (String) -> Double,
  ): List<Named> {
    if (!style.points || !style.names) return emptyList()
    val noteNames = mutableMapOf<Int, String>()
    val named = points.mapNotNull { point ->
      val hertz = point.hertz ?: return@mapNotNull null
      val name = noteName(hertz)
      noteNames[point.id] = name
      NamePlaces.Point(
        id = point.id,
        x = clamp01(point.x) * width,
        y = clamp01(point.y) * height,
        width = measure(name) + 12.0,
      )
    }
    val inside = NamePlaces.Box(2.0, 2.0, width - 4.0, height - 4.0)
    val line = if (playhead != null) listOf(NamePlaces.Box(playhead * width - 3.0, 0.0, 6.0, height)) else emptyList()
    val boxes = places.place(
      points = named,
      height = 18.0,
      gap = 5.0 + 6.0 * grown(style),
      space = inside,
      clear = clear + line,
    )
    return named.mapNotNull { one -> boxes[one.id]?.let { Named(noteNames[one.id].orEmpty(), it) } }
  }

  /**
   * All that is drawn of the points at a time, in a space of this size, the lowest first. `playhead` is
   * where a score is read, 0 to 1 across.
   */
  fun marks(
    points: List<ScanPoint>,
    width: Double,
    height: Double,
    time: Double,
    style: PointStyle,
    playhead: Double? = null,
  ): List<Mark> {
    if (!style.points || (points.isEmpty() && playhead == null)) {
      past.clear()
      return emptyList()
    }
    // A path may leave the picture; its points then wait at the edge, where the engine reads them.
    val at = points.map { Point(clamp01(it.x) * width, clamp01(it.y) * height) }
    val palette = style.palette.ifEmpty { listOf(RGB.WHITE) }
    val colours = points.mapIndexed { i, point ->
      if (style.isAuto) point.under?.opposite ?: RGB.WHITE else palette[i % palette.size]
    }
    val grown = grown(style)
    val beats = !style.calm
    val marks = points.flatMapTo(mutableListOf()) { loopMarks(it.loop, width, height) }

    if (beats) {
      past.removeAll { time - it.at > KEPT || time < it.at }
      for (one in past) {
        val alpha = 0.5 * exp(-(time - one.at) / FADE)
        for (dots in one.dots) {
          marks.add(Mark(Shape.Dots(dots.places.toList(), radius = 4.0 * grown), dots.colour, alpha))
        }
      }
      if (past.lastOrNull()?.let { time - it.at >= APART } != false) {
        val dots = mutableListOf<DotGroup>()
        for (i in points.indices) {
          if (points[i].hertz == null) continue
          val existing = dots.firstOrNull { it.colour == colours[i] }
          if (existing != null) existing.places.add(at[i]) else dots.add(DotGroup(colours[i], mutableListOf(at[i])))
        }
        past.add(Snapshot(time, dots))
      }
    } else {
      past.clear()
    }

    // Light on dark, to be seen on any picture. It takes the place of the line through the points, which all stand on it.
    if (playhead != null) {
      val x = playhead * width
      val ends = listOf(Point(x, 0.0), Point(x, height))
      marks.add(Mark(Shape.Line(ends, width = 4.0), RGB.BLACK, 0.35))
      marks.add(Mark(Shape.Line(ends, width = 2.0), RGB.WHITE, 0.9))
    }

    // The line three times, a little apart, in the first three colours.
    if (style.lines && playhead == null && at.size > 1) {
      val three = if (style.isAuto) colours else palette
      for ((nth, aside) in listOf(-3.0, 0.0, 3.0).withIndex()) {
        marks.add(Mark(Shape.Line(at.map { Point(it.x + aside, it.y) }, width = 2.0), three[nth % three.size], 0.5))
      }
    }

    for ((i, point) in points.withIndex()) {
      if (point.hertz == null) {
        marks.add(Mark(Shape.Ring(at[i], radius = 4.0 * grown, width = 1.5), RGB.WHITE, 0.55))
        continue
      }
      val beat = if (beats) 1.0 + 0.2 * sin(time * 5.0 + i) else 1.0
      marks.add(Mark(Shape.Glow(at[i], radius = 28.0 * grown * beat), colours[i], 0.85))
      if (beats) {
        // A hand that turns, as long as it beats.
        val angle = time / 0.3 + i * 2.0 * PI / points.size
        val length = (20.0 + 8.0 * sin(time * 10.0 + i)) * grown
        val tip = Point(at[i].x + cos(angle) * length, at[i].y + sin(angle) * length)
        marks.add(Mark(Shape.Line(listOf(at[i], tip), width = 1.5), colours[i], 0.7))
      }
      marks.add(Mark(Shape.Dots(listOf(at[i]), radius = 6.0 * grown), RGB.WHITE, 1.0))
      marks.add(Mark(Shape.Ring(at[i], radius = 6.0 * grown, width = 1.0), RGB.BLACK, 0.35))
    }
    return marks
  }

  private companion object {
    /** A trail fades to a third in this time, and is let go after `KEPT`. */
    const val FADE = 0.16
    const val KEPT = 0.42
    const val APART = 0.03

    /** How much larger than usual a point is drawn. */
    fun grown(style: PointStyle): Double = max(1.0, style.size * 0.375)

    /** The nearest note name to a pitch, using Legend.Arc so note names are defined once. */
    fun noteName(hertz: Double): String {
      val midi = roundHalfAwayFromZero(69.0 + 12.0 * log2(hertz / 440.0)).toInt()
      val note = ((midi % 12) + 12) % 12
      val octave = floor(midi / 12.0).toInt() - 1
      return "${Legend.Arc(note, 0.0, 0.0).name}$octave"
    }

    /**
     * The loop of a point in landscape mode: a light line on a dark one, to be seen on any picture.
     * Where a path jumps, as a line that starts again at the left does, the loop has a gap.
     */
    fun loopMarks(loop: List<Point>, width: Double, height: Double): List<Mark> {
      var before = loop.lastOrNull() ?: return emptyList()
      fun place(p: Point) = Point(p.x * width, p.y * height)
      val lines = mutableListOf(mutableListOf(place(before)))
      for (next in loop) {
        if (max(abs(next.x - before.x), abs(next.y - before.y)) > 0.2) lines.add(mutableListOf())
        lines[lines.lastIndex].add(place(next))
        before = next
      }
      val kept = lines.filter { it.size > 1 }
      val styles = listOf(
        Triple(RGB.BLACK, 0.28, 3.5),
        Triple(RGB.WHITE, 0.75, 1.25),
      )
      return styles.flatMap { (colour, alpha, stroke) ->
        kept.map { Mark(Shape.Line(it, width = stroke), colour, alpha) }
      }
    }
  }
}
