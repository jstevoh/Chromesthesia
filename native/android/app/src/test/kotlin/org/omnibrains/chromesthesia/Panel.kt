package org.omnibrains.chromesthesia

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isPopup
import androidx.compose.ui.test.junit4.ComposeContentTestRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.omnibrains.chromesthesia.kit.Parameter
import kotlin.math.abs
import kotlin.math.log2
import kotlin.math.sqrt

/**
 * A page of controls held to a list of what must be on it, line by line, in order. Every slider goes to both its ends
 * and the middle, every switch over and back, every menu through all of its choices, and the engine must have moved
 * by exactly that and nothing else. A control that is missing, or that no line names, fails.
 */
sealed interface Line {
  val key: String
  val nth: Int?

  /** `low` and `high` are what is said beside the slider at its ends. `also` may move with it. */
  class Dial(val name: String, override val key: String, val range: ClosedFloatingPointRange<Double>, val low: String, val high: String, override val nth: Int? = null, val byEar: Boolean = false) : Line
  class Toggle(val name: String, override val key: String, override val nth: Int? = null) : Line
  /** `some` are choices as they are named, by their numbers; `all` is how many there are. */
  class Choice(val name: String, override val key: String, val some: Map<Int, String>, override val nth: Int? = null, val all: Int = Parameter.named(key).choices.size) : Line
  /** All in sight; `names` by the engine's numbers from `first` on. */
  class Segments(val name: String, override val key: String, val names: List<String>, val first: Int = 0) : Line { override val nth get() = null }
  /** On the page, and tried by a test of its own. */
  class Own(val tag: String) : Line { override val key get() = tag; override val nth get() = null }
}

/** Shows `page` alone. */
fun ComposeContentTestRule.showPage(synth: Synth, page: @Composable () -> Unit) = setContent {
  Dressed { CompositionLocalProvider(LocalSynth provides synth) { Column(androidx.compose.ui.Modifier.verticalScroll(rememberScrollState())) { page() } } }
}

private val tagged = SemanticsMatcher("has a tag") { SemanticsProperties.TestTag in it.config }

/** The page now has exactly the controls of `lines`, in that order, and each does its work. */
fun ComposeContentTestRule.prove(synth: Synth, lines: List<Line>) {
  val there = onAllNodes(tagged).fetchSemanticsNodes().map { it.config[SemanticsProperties.TestTag] }
  assertEquals("the controls on the page", lines.map { tag(it.key, it.nth) }.joinToString("\n"), there.joinToString("\n"))
  for (line in lines) when (line) {
    is Line.Dial -> dial(synth, line)
    is Line.Toggle -> toggle(synth, line)
    is Line.Choice -> choice(synth, line)
    is Line.Segments -> segments(synth, line)
    is Line.Own -> {}
  }
}

private fun ComposeContentTestRule.control(line: Line) = onNodeWithTag(tag(line.key, line.nth)).performScrollTo()
private fun SemanticsNodeInteraction.says() = fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription)
private fun SemanticsNodeInteraction.isCalled(name: String) {
  val node = fetchSemanticsNode().config
  val names = node.getOrNull(SemanticsProperties.ContentDescription).orEmpty() + node.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text }
  assertTrue("$names is not called $name", names.any { it == name })
}

/** All of the engine's numbers. */
private fun numbers(synth: Synth) = Parameter.all.associate { p -> p.key to List(p.count) { synth.engine[p, it] } }

/** What `act` moved, as "key.nth", and that it moved to `value` in every place it should. */
private fun moves(synth: Synth, line: Line, value: Double, act: () -> Unit) {
  val before = numbers(synth)
  act()
  val after = numbers(synth)
  for ((key, was) in before) for (at in was.indices) {
    val now = after.getValue(key)[at]
    if (key == line.key && (line.nth == null || line.nth == at)) assertTrue("$key $at is $now, not $value", abs(now - value) <= 1e-5 * maxOf(1.0, abs(value)))
    else assertEquals("$key $at moved with ${line.key} ${line.nth ?: ""}", was[at], now, 0.0)
  }
}

private fun ComposeContentTestRule.dial(synth: Synth, line: Line.Dial) {
  val slider = control(line)
  slider.isCalled(line.name)
  val (low, high) = line.range.start to line.range.endInclusive
  fun place(v: Double) = (if (line.byEar) log2(v) else v).toFloat()
  fun go(to: Double) = moves(synth, line, to) { slider.performSemanticsAction(SemanticsActions.SetProgress) { it(place(to)) }; waitForIdle() }
  go(if (line.byEar) sqrt(low * high) else (low + high) / 2)
  go(low)
  assertEquals("${line.key} at its low end", line.low, slider.says())
  go(high)
  assertEquals("${line.key} at its high end", line.high, slider.says())
}

private fun ComposeContentTestRule.toggle(synth: Synth, line: Line.Toggle) {
  val switch = control(line)
  switch.isCalled(line.name)
  val was = synth.isOn(line.key, line.nth)
  moves(synth, line, if (was) 0.0 else 1.0) { switch.performClick(); waitForIdle() }
  moves(synth, line, if (was) 1.0 else 0.0) { control(line).performClick(); waitForIdle() }
}

private fun ComposeContentTestRule.segments(synth: Synth, line: Line.Segments) {
  control(line).isCalled(line.name)
  val was = synth[line.key].toInt() - line.first
  for (at in line.names.indices.filter { it != was } + was) moves(synth, line, (line.first + at).toDouble()) {
    onNodeWithContentDescription("${line.name}: ${line.names[at]}").performClick(); waitForIdle()
  }
}

private fun ComposeContentTestRule.choice(synth: Synth, line: Line.Choice) {
  control(line).isCalled(line.name)
  val was = synth[line.key, line.nth].toInt()
  // The one it stands on last, so that every step is a change and the page is as it was.
  for (at in (0..<line.all).filter { it != was } + was) {
    control(line).performClick()
    waitForIdle()
    val items = onAllNodes(hasClickAction() and hasAnyAncestor(isPopup()))
    assertEquals("the choices of ${line.key}", line.all, items.fetchSemanticsNodes().size)
    moves(synth, line, at.toDouble()) { items[at].performScrollTo().performClick(); waitForIdle() }
    line.some[at]?.let { assertEquals("choice $at of ${line.key}", it, control(line).says()) }
  }
}

/** Opens a menu and takes one of its choices. */
fun ComposeContentTestRule.take(tag: String, choice: String) {
  onNodeWithTag(tag).performScrollTo().performClick()
  waitForIdle()
  onNode(hasText(choice) and hasAnyAncestor(isPopup())).performScrollTo().performClick()
  waitForIdle()
}
