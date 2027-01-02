package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * A way for the points to move over the picture: the two formulas of a patch, with a name. The web's forty
 * (src/presets/scanPatterns.ts), sixteen that only the app has, and the person's own. After ScanPath.swift.
 */
data class ScanPath(
  val name: String,
  val about: String = "",
  /** The heading it stands under. */
  val kind: String = YOURS,
  val x: String,
  val y: String,
  /** How it was made, if it came out of the maker, to go on from there. */
  val maker: PathMaker? = null,
) {
  val id: String get() = "$kind/$name"
  val formulas: List<String> get() = listOf(x, y)

  internal fun json(): JsonObject = JsonObject(
    mapOf("name" to name, "about" to about, "kind" to kind, "x" to x, "y" to y).mapValues { JsonPrimitive(it.value) } +
      (maker?.let { mapOf("maker" to it.json()) } ?: emptyMap()),
  )

  companion object {
    const val YOURS = "Yours"
    /** The headings, in the order they are shown. */
    val kinds = listOf("Loops", "Spirals and bursts", "Waves", "Lines", "Grids and stars", "Wandering")
    /** The ones only the app has come first, because they are the ones nobody has seen. */
    val shipped: List<ScanPath> by lazy { read("app-scan-paths") + read("scan-paths") }
    /** A few to show before all are asked for: one or two of each kind, the ones that look least like each other. */
    val few: List<ScanPath> by lazy {
      listOf("Rose Petals", "Five-Point Star", "Pendulum Wave", "Sunflower", "Typewriter", "Fireflies", "Kaleidoscope", "Planets", "Horizontal Scan", "Circular Orbit")
        .mapNotNull { name -> shipped.firstOrNull { it.name == name } }
    }

    private const val FUNCTIONS =
      "sinh?|cosh?|tanh?|asinh?|acosh?|atan[2h]?|expm1|exp|log1p|log2|log10|log|sqrt|cbrt|pow|hypot|abs|sign|floor|ceil|round|trunc|min|max|random"
    private val bareCall = Regex("(?<![A-Za-z0-9_.])($FUNCTIONS)\\(")
    private val barePi = Regex("(?<![A-Za-z0-9_.])(pi|PI|π)(?![A-Za-z0-9_])")

    /**
     * What a person types, as the engine reads it: `cos(t)` and `pi` are how anyone writes them, but the web and the engine
     * share a grammar that knows only `Math.cos(t)` and `Math.PI`, and a saved patch has to play in both.
     */
    fun spelled(typed: String): String = barePi.replace(bareCall.replace(typed, "Math.$1("), "Math.PI")

    internal fun read(file: String): List<ScanPath> = contents(file).mapNotNull(::of)
    internal fun of(json: JsonElement): ScanPath? {
      val one = json as? JsonObject ?: return null
      fun word(key: String) = one[key]?.asJsonString()
      return ScanPath(
        name = word("name") ?: return null, about = word("about") ?: return null, kind = word("kind") ?: return null,
        x = word("x") ?: return null, y = word("y") ?: return null, maker = one["maker"]?.let(PathMaker::of),
      )
    }

    /** The path that plays, by its formulas: a patch keeps those and no name. */
    fun playing(formulas: List<String>, own: List<ScanPath> = emptyList()): ScanPath? = (own + shipped).firstOrNull { it.formulas == formulas }

    /** All of them under their headings, the person's own first. */
    fun grouped(own: List<ScanPath> = emptyList()): List<Pair<String, List<ScanPath>>> {
      val all = (own + shipped).groupBy { it.kind }
      return (listOf(YOURS) + kinds).mapNotNull { kind -> all[kind]?.let { kind to it } }
    }

    /**
     * Where the points are at `until` and were a little before, for a small picture of the path. A row for each moment, the oldest
     * first; each point as 0 to 1 across the picture and down it. Empty for a formula that can't be used.
     */
    fun trail(formulas: List<String>, points: Int = 16, moments: Int = 36, apart: Double = 0.045, until: Double = 3.1): List<List<Pair<Double, Double>>> {
      if (formulas.size != 2 || points <= 0 || moments <= 0) return emptyList()
      val times = DoubleArray(moments) { until - (moments - 1 - it) * apart }
      // The size the app scans every picture at.
      val (x, y) = formulas.map { Core.trace(it, times, points, 320.0, 180.0) ?: return emptyList() }
      return List(moments) { m -> List(points) { x[m * points + it] / 320 to y[m * points + it] / 180 } }
    }
  }
}

/** The paths a person saved, the newest first. They stay on this phone; a patch carries its path with it. Each change gives a new shelf. */
data class PathShelf(val paths: List<ScanPath> = emptyList()) {
  fun data(): ByteArray = JsonArray(paths.map { it.json() }).toString().encodeToByteArray()

  /** "My path 1", or the next number that is free. */
  val nextName: String get() = generateSequence(1) { it + 1 }.map { "My path $it" }.first { name -> paths.none { it.name == name } }
  val isFull: Boolean get() = paths.size >= MOST

  /** With this one, in place of one of the same name. Null when there is no room. */
  fun save(formulas: List<String>, name: String, maker: PathMaker? = null): PathShelf? {
    val called = PatchFile.clean(name).ifEmpty { nextName }
    val others = paths.filter { it.name != called }
    if (formulas.size != 2 || others.size == paths.size && isFull) return null
    return PathShelf(listOf(ScanPath(called, x = formulas[0], y = formulas[1], maker = maker?.takeIf { it.formulas == formulas })) + others)
  }
  fun delete(path: ScanPath) = PathShelf(paths.filter { it.id != path.id })

  companion object {
    const val MOST = 100
    /** What can't be read, or can't be played, is left out. */
    fun read(data: ByteArray): PathShelf = PathShelf(
      (PatchFile.json(data) as? JsonArray).orEmpty().filter(PatchFile::canBeWritten).mapNotNull(ScanPath::of)
        .filter { path -> path.kind == ScanPath.YOURS && path.formulas.all { it.length <= 2000 && Core.isFormula(it) } }.take(MOST),
    )
  }
}
