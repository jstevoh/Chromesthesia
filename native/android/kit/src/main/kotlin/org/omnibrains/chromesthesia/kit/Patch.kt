package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * A patch in the web app's saved format (src/patch/patchFormat.ts). Its fields are kept as they
 * came, including settings the engine doesn't know, so nothing is lost on the way through.
 */
class Patch(
  id: String? = null,
  val name: String,
  val about: String = "",
  trim: Double? = null,
  fields: Map<String, JsonElement>,
  /** One of those that show what the app can do, which stand first in the browser. */
  val isShowpiece: Boolean = false,
) {
  /** A shipped patch's id is its name; one that a person saved has one of its own. */
  val id: String = id ?: name
  val fields: Map<String, JsonElement> = fields.toMap()

  /**
   * What brings it to the level of the other patches, in dB (src/audio/levels.ts). A saved patch
   * takes the trim of the shipped one it was made from, whose name is in `patchName`.
   */
  val trim: Double = trim ?: trimIn(this.fields)

  /** The path of its points along one axis, or the web's default for a patch that has none. */
  fun formula(axis: Engine.Axis): String {
    val key = if (axis == Engine.Axis.X) "formulaX" else "formulaY"
    return fields[key]?.asJsonString() ?: PatchFormat.web.start[key] ?: ""
  }

  companion object {
    /** Those that the web has too. */
    internal val web: List<Patch> by lazy { patchesIn("patches") }

    /** Those that play what only the app can. Any setting left out starts at its default. */
    internal val own: List<Patch> by lazy { patchesIn("app-patches") }

    /** The patches the app ships with, First Light in front: the web's, then the app's own. */
    val shipped: List<Patch> by lazy { web + own }

    /**
     * As on the web: a patch with no `patchName` has 0 dB trim; one made from a missing or unknown
     * shipped patch has the plain settings' trim.
     */
    private fun trimIn(fields: Map<String, JsonElement>): Double {
      if ("patchName" !in fields) return 0.0
      val raw = fields["patchName"]?.asJsonString()
      val name = raw?.let { PatchFormat.web.renamed[it] ?: it }
      return shipped.firstOrNull { it.name == name }?.trim ?: PatchFormat.web.plainTrim
    }

    private fun patchesIn(file: String): List<Patch> = contents(file).mapNotNull { one ->
      val name = one["name"]?.asJsonString() ?: return@mapNotNull null
      val data = one["data"] as? JsonObject ?: return@mapNotNull null
      Patch(
        name = name,
        about = one["description"]?.asJsonString().orEmpty(),
        trim = one["trim"]?.asJsonNumber() ?: 0.0,
        isShowpiece = one["showpiece"]?.asJsonBoolean() == true,
        fields = data,
      )
    }
  }
}

/** The list of JSON objects in one of the shared resource files. */
internal fun contents(file: String): List<JsonObject> =
  (Shared.json(file) as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()

private val surfaceTraits = setOf("edges", "texture", "size")

/** Whether any voice mapping follows edges, texture, or the size of areas. */
internal val Patch.followsSurface: Boolean
  get() {
    val mappings = fields["voiceMappings"] as? JsonArray ?: return false
    // Matches Swift's `[[String: String]]` cast: every mapping entry must hold string values only.
    val objects = mappings.map { item ->
      val obj = item as? JsonObject ?: return false
      if (!obj.values.all { it.asJsonString() != null }) return false
      obj
    }
    return objects.any { obj -> obj.values.any { it.asJsonString() in surfaceTraits } }
  }

/** The engine's parameters grouped by the top-level patch setting they belong to. */
private val patchSettings: Map<String, List<Parameter>> by lazy {
  Parameter.all.filter { it.key !in PatchFormat.unsavedKeys }.groupBy { it.key.substringBefore('.') }
}

/** Plays a patch. Unset controls return to their defaults; unreadable settings are skipped. */
fun Engine.load(patch: Patch) {
  together(fresh = true) {
    for (p in Parameter.all) {
      if (p.key in PatchFormat.deviceKeys) continue
      for (voice in 0 until p.count) {
        this[p, voice] = PatchFormat.given(p, voice, patch.fields)
      }
    }
    this[Parameter.named("scannerTrim")] = patch.trim
    this[Parameter.named("droneTrim")] = patch.drone?.trim ?: 0.0
    val plain = Patch(name = "", fields = emptyMap())
    for (axis in listOf(Engine.Axis.X, Engine.Axis.Y)) {
      if (setFormula(axis, patch.formula(axis)) != null) {
        setFormula(axis, plain.formula(axis))
      }
    }
  }
}

/**
 * The patch with every control as it is now, to save or send. Unknown fields and unmoved numbers
 * keep their original JSON elements.
 */
fun Engine.sound(of: Patch): Patch {
  val fields = of.fields.toMutableMap()
  for ((key, parts) in patchSettings) {
    // App-only settings are written only once used, because the web reports settings it leaves out.
    val missingShared = fields[key] == null && key !in PatchFormat.ownKeys
    if (missingShared || isMoved(parts, from = of)) {
      // Another effect has different sliders, so the previous effect's sliders are discarded.
      val old = if (hasOtherEffect(parts, than = of)) null else fields[key]
      fields[key] = written(key, parts, over = old)
    }
  }
  return Patch(id = of.id, name = of.name, about = of.about, trim = of.trim, fields = fields)
}

/** Whether any control has moved since `from` was loaded. */
fun Engine.isMoved(from: Patch): Boolean = patchSettings.values.any { isMoved(it, from = from) }

private fun Engine.hasOtherEffect(parts: List<Parameter>, than: Patch): Boolean =
  parts.firstOrNull()?.effect?.let { isMoved(listOf(it), from = than) } ?: false

private fun Engine.isMoved(parts: List<Parameter>, from: Patch): Boolean =
  hasOtherEffect(parts, than = from) || parts.any { p ->
    (0 until p.count).any { voice ->
      val expected = PatchFormat.given(p, voice, from.fields).coerceIn(p.min, p.max)
      this[p, voice] != expected
    }
  }

private fun Engine.written(key: String, parts: List<Parameter>, over: JsonElement?): JsonElement {
  val first = parts.firstOrNull()
  val chooser = first?.effect
  if (first != null && chooser != null) {
    val sliders = (over as? JsonObject)?.toMutableMap() ?: mutableMapOf()
    val effect = this[chooser].toInt()
    for (nth in 0 until first.count) {
      val slider = first.slider(nth, effect) ?: continue
      sliders[slider.key] = numberJson(this[first, nth])
    }
    return JsonObject(sliders)
  }

  fun word(p: Parameter, voice: Int): JsonElement {
    val v = this[p, voice]
    if (p.isSwitch) return JsonPrimitive(v >= 0.5)
    if (p.choices.isEmpty()) return numberJson(v)
    val choice = p.choices[v.toInt()]
    // Numeric choice names (e.g. 64, 128 or 256 score rows) are stored as numbers.
    return choice.toIntOrNull()?.let(::JsonPrimitive) ?: JsonPrimitive(choice)
  }

  /**
   * Walks the dotted path beneath `key`. Voice arrays like `droneVoices.adsr.attack` fan out
   * across each voice; `rack.cables.*` lives inside the object's `cables` array; and step-grid
   * parameters like `droneSequencerVoices.pitch` write a list of 16 steps inside each voice.
   */
  fun put(p: Parameter, path: List<String>, voice: Int?, old: JsonElement?): JsonElement {
    if (p.count > 1 && voice == null && path.firstOrNull() != "cables") {
      val list = old as? JsonArray
      return JsonArray(List(p.lists) { index -> put(p, path, index, list?.getOrNull(index)) })
    }
    val part = path.firstOrNull() ?: run {
      if (!p.hasSteps || voice == null) return word(p, voice ?: 0)
      return JsonArray(List(Parameter.STEPS) { step -> word(p, voice * Parameter.STEPS + step) })
    }
    val group = (old as? JsonObject)?.toMutableMap() ?: mutableMapOf()
    group[part] = put(p, path.drop(1), voice, group[part])
    return JsonObject(group)
  }

  val all = parts.fold(over) { current, p ->
    put(p, p.key.split('.').drop(1), voice = null, old = current)
  }

  if (key == PatchFormat.SEQUENCE && all is JsonArray) {
    val objects = all.map { it as? JsonObject }
    if (objects.all { it != null }) {
      // The web's grid requires a name on every voice, so fill missing ones from defaults.
      val defaults = Patch.voiceNames(emptyMap())
      return JsonArray(
        objects.filterNotNull().zip(defaults).map { (voice, name) ->
          if ("name" in voice) voice else JsonObject(voice + ("name" to JsonPrimitive(name)))
        },
      )
    }
  }

  if ((key == "rack" || key.endsWith("Rack")) && all is JsonObject) {
    if (all["model"]?.asJsonString() == "none") return JsonNull
    val rack = all.toMutableMap()
    val cables = (rack["cables"] as? JsonArray).orEmpty().filter { item ->
      ((item as? JsonObject)?.get("amount")?.asJsonNumber() ?: 0.0) != 0.0
    }
    if (cables.isEmpty()) rack.remove("cables") else rack["cables"] = JsonArray(cables)
    return JsonObject(rack)
  }

  return all ?: JsonNull
}

private fun numberJson(value: Double): JsonPrimitive = JsonPrimitive(if (value == 0.0) 0.0 else value)
