package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonPrimitive
import java.nio.file.Files
import kotlin.math.PI
import kotlin.math.hypot
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The named scan paths, the maker and the paths a person saves: ScanPathTests.swift. */
class ScanPathTest {
  private val lone = Regex("\\bi\\b")
  /** How much of six minutes is outside the picture, with points up to 15.5 as when there are 32. */
  private fun outside(formulas: List<String>): Double {
    val all = listOf("i", "(i + 0.5)").flatMap { half ->
      ScanPath.trail(formulas.map { lone.replace(it, half) }, moments = 1200, apart = 0.31, until = 372.0).flatten()
    }
    val inside = -1e-9..1 + 1e-9
    return if (all.isEmpty()) 1.0 else all.count { it.first !in inside || it.second !in inside }.toDouble() / all.size
  }
  private fun gap(a: List<Pair<Double, Double>>, b: List<Pair<Double, Double>>) = a.zip(b).maxOf { (p, q) -> hypot(p.first - q.first, p.second - q.second) }
  /** How far a path's points get from where they were, in parts of the picture. */
  private fun moves(formulas: List<String>) = ScanPath.trail(formulas).let { trail -> trail.maxOfOrNull { gap(it, trail[0]) } ?: 0.0 }

  @Test fun areAllThereUnderAHeading() {
    assertEquals(16, ScanPath.read("app-scan-paths").size)
    assertEquals(40, ScanPath.read("scan-paths").size)
    assertEquals(56, ScanPath.shipped.map { it.name }.toSet().size)
    assertEquals(ScanPath.kinds, ScanPath.grouped().map { it.first })
    assertEquals(56, ScanPath.grouped().sumOf { it.second.size })
    assertEquals(10, ScanPath.few.size)
    for (path in ScanPath.shipped) assertEquals(path, ScanPath.playing(path.formulas))
    assertNull(ScanPath.playing(listOf("w/2", "h/2")))
  }

  @Test fun stayInThePictureAndMove() {
    for (path in ScanPath.read("app-scan-paths")) {
      assertEquals(0.0, outside(path.formulas), path.name)
      assertTrue(moves(path.formulas) > 0.05, path.name)
    }
    for (path in ScanPath.read("scan-paths")) assertTrue(outside(path.formulas) < 0.12, path.name)
  }

  @Test fun aBadFormulaHasNoTrail() {
    assertTrue(ScanPath.trail(listOf("w/", "h/2")).isEmpty())
    assertTrue(ScanPath.trail(listOf("w/2")).isEmpty())
    val trail = ScanPath.trail(listOf("(i / n) * w", "h * 0.25"), points = 16, moments = 3)
    assertEquals(3, trail.size)
    assertEquals(0.25 to 0.25, trail[2][4])
  }

  @Test fun readsEquationsAsPeopleWriteThem() {
    assertEquals("w/2 + Math.cos(t + i)*w*0.4", ScanPath.spelled("w/2 + cos(t + i)*w*0.4"))
    assertEquals("Math.sin(2*Math.PI*t)", ScanPath.spelled("sin(2*pi*t)"))
    for (name in "sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh exp expm1 log log1p log2 log10 sqrt cbrt abs sign floor ceil round trunc min max hypot".split(" ")) {
      val call = "$name(${if (name == "atanh") 0.5 else 1})" // atanh(1) is infinite, which is no place
      assertTrue(ScanPath.trail(listOf(call, "h/2")).isEmpty(), "$name is read without help")
      assertTrue(ScanPath.trail(listOf(ScanPath.spelled(call), "h/2")).isNotEmpty(), name)
    }
    assertTrue(ScanPath.trail(listOf(ScanPath.spelled("pow(t, 2) + atan2(1, 2) + random()"), "h/2")).isNotEmpty())
    for (path in ScanPath.shipped) assertEquals(path.formulas, path.formulas.map(ScanPath::spelled))
  }

  @Test fun theMakerStaysInThePicture() {
    for (shape in PathMaker.Shape.entries) for (detail in shape.range ?: 1..1) for ((wobble, spread, backwards) in listOf(Triple(0.0, 1.0, false), Triple(1.0, 1.0, true), Triple(0.5, 0.0, false), Triple(0.3, 0.37, true))) {
      val maker = PathMaker(shape, 1.0, 1.0, detail, spread, wobble, backwards)
      assertEquals(0.0, outside(maker.formulas), "$maker")
    }
    // Numbers out of a file from elsewhere.
    for (shape in PathMaker.Shape.entries) assertEquals(0.0, outside(PathMaker(shape, Double.NaN, 90.0, -4, 7.0, Double.NEGATIVE_INFINITY).formulas), "$shape")
  }

  @Test fun everySliderOfTheMakerDoesSomething() {
    for (shape in PathMaker.Shape.entries) {
      val start = PathMaker(shape, detail = shape.range?.first ?: 5)
      val before = ScanPath.trail(start.formulas)
      assertTrue(moves(start.formulas) > 0.02, "$shape")
      val changes = listOf(start.copy(width = 0.4), start.copy(height = 0.4), start.copy(spread = 0.3), start.copy(wobble = 0.6), start.copy(backwards = true)) +
        (if (shape.range == null) emptyList() else listOf(start.copy(detail = start.detail + 1)))
      for (maker in changes) assertTrue(before.zip(ScanPath.trail(maker.formulas)).maxOf { (a, b) -> gap(a, b) } > 0.02, "$maker")
    }
  }

  @Test fun aStarHasItsTips() {
    for (tips in 3..11) {
      val turn = 2 * PI / 0.3
      val far = ScanPath.trail(PathMaker(PathMaker.Shape.STAR, 1.0, 1.0, tips).formulas, points = 1, moments = 6000, apart = turn / 6000, until = turn)
        .map { hypot(it[0].first - 0.5, it[0].second - 0.5) }
      assertEquals(tips, far.indices.count { far[it] > 0.495 && far[it] >= far[(it + 1) % far.size] && far[it] > far[(it + far.size - 1) % far.size] })
    }
  }

  @Test fun areSavedUnderAName() {
    val maker = PathMaker()
    var shelf = assertNotNull(PathShelf().save(maker.formulas, "  ", maker))
    assertEquals("My path 1", shelf.paths[0].name)
    assertEquals(maker, shelf.paths[0].maker)
    assertEquals("My path 2", shelf.nextName)
    shelf = shelf.save(listOf("w/2", "h/2"), "Middle", maker)!!
    assertNull(shelf.paths[0].maker)
    shelf = shelf.save(listOf("w/3", "h/2"), "My path 1")!!
    assertEquals(listOf("My path 1", "Middle"), shelf.paths.map { it.name })
    assertEquals("Middle", ScanPath.playing(listOf("w/2", "h/2"), shelf.paths)?.name)
    assertEquals("Yours", ScanPath.grouped(shelf.paths).first().first)
    shelf = shelf.save(maker.formulas, "Made", maker)!!
    assertEquals(shelf, PathShelf.read(shelf.data()))
    assertEquals(maker, PathMaker.read(maker.data()))
    shelf = shelf.delete(shelf.paths[1])
    assertEquals(listOf("Made", "Middle"), shelf.paths.map { it.name })
    while (!shelf.isFull) shelf = shelf.save(listOf("w/2", "h/2"), "")!!
    assertNull(shelf.save(listOf("w/2", "h/2"), "One more"))
    assertEquals(PathShelf.MOST, shelf.save(listOf("w/4", "h/2"), "Middle")!!.paths.size)
  }

  @Test fun readsAFileWithCare() {
    val text = """[{"name":"Good","about":"","kind":"Yours","x":"w/2","y":"h/2"},{"name":"Bad","about":"","kind":"Yours","x":"w/","y":"h/2"},7,{"name":"Half"}]"""
    assertEquals(listOf("Good"), PathShelf.read(text.encodeToByteArray()).paths.map { it.name })
    assertTrue(PathShelf.read("no".encodeToByteArray()).paths.isEmpty())
    assertNull(PathMaker.read("""{"shape":"flower","width":-1e999}""".encodeToByteArray()))
  }

  @Test fun theOnesToStartWithStandFirstWithADroneOfTheirOwn() {
    val (heading, first) = Patch.grouped(Patch.shipped).first()
    assertEquals("Start here", heading)
    assertEquals(14, first.size)
    assertEquals(Patch.shipped.map { it.id }.toSet(), Patch.inOrder.map { it.id }.toSet())
    assertEquals(first, Patch.inOrder.take(14))
    assertTrue(first.any { it.matches("score") } && first.any { it.matches("rack") })
    val own = first.first { it.fields["isDroneEnabled"] != null }
    val before = Patch.shipped.first { !it.isShowpiece }.keepingDrone(first.last())
    assertEquals(own, own.keepingDrone(before))
  }

  /** "-1e999" is read as minus infinity, which nobody could write again (2.85). */
  @Test fun numbersThatAreNoneStayOut() {
    val file = PatchFile.fromText("""{"app":"chromesthesia","version":1,"name":"Loud","data":{"scanSpeed":-1e999,"rack":{"model":"bell","deep":[1e999]},"bpm":90}}""")
    assertEquals(setOf("bpm"), file.fields.keys)
    val folder = Files.createTempDirectory("chroma-damaged").toFile()
    val saved = Library(folder) { 1.0 }.save(Patch(name = "Good", fields = mapOf("bpm" to JsonPrimitive(90))), "Good").saved
    folder.listFiles()!!.single().let { it.writeText(it.readText().replace("90", "1e999")) }
    assertTrue(Library(folder) { 2.0 }.patches.none { it.id == saved.id })
    folder.deleteRecursively()
  }
}
