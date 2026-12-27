package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.math.floor

/** What the web app says of its saved format, read from the shared patch-format.json. */
internal class PatchFormat(
  val version: Int,
  /** The web app's address, which every link starts with. */
  val page: String,
  /** The settings, in the order a link holds them. */
  val order: List<String>,
  /** The names inside a setting that is a group, or a list of groups, in a link's order. */
  val nested: Map<String, List<String>>,
  /** By the engine's name for them: a voice's steps are "droneSequencerVoices.steps". */
  val switches: Set<String>,
  /** The settings that may be null: "no Rack", "no preset chosen". */
  val nullable: Set<String>,
  /** The path of a patch that has none. */
  val start: Map<String, String>,
  /** The dB for a patch made from none of the shipped ones. */
  val plainTrim: Double,
  /** Shipped patches that have another name now, by the one that patches and links were saved under. */
  val renamed: Map<String, String>,
) {
  companion object {
    val web: PatchFormat by lazy {
      val root = Shared.json("patch-format").jsonObject
      PatchFormat(
        version = root.getValue("version").jsonPrimitive.int,
        page = root.getValue("page").jsonPrimitive.content,
        order = root.getValue("order").jsonArray.map { it.jsonPrimitive.content },
        nested = root.getValue("nested").jsonObject.mapValues { (_, list) ->
          list.jsonArray.map { it.jsonPrimitive.content }
        },
        switches = root.getValue("switches").jsonArray.map { it.jsonPrimitive.content }.toSet(),
        nullable = root.getValue("nullable").jsonArray.map { it.jsonPrimitive.content }.toSet(),
        start = root.getValue("start").jsonObject.mapValues { (_, v) -> v.jsonPrimitive.content },
        plainTrim = root.getValue("plainTrim").jsonPrimitive.double,
        renamed = root.getValue("renamed").jsonObject.mapValues { (_, v) -> v.jsonPrimitive.content },
      )
    }

    /** The device's own settings, which stay as they are when a patch loads. */
    val deviceKeys: Set<String> = setOf("volume", "limiterCeiling")

    /** What a saved patch has no place for. */
    val unsavedKeys: Set<String> = deviceKeys + setOf("scannerTrim", "droneTrim")

    const val SEQUENCE = "droneSequencerVoices"

    /** The engine's numbers grouped by the top-level setting name of a patch. */
    private val settings: Map<String, List<Parameter>> by lazy {
      Parameter.all.filter { it.key !in unsavedKeys }.groupBy { it.key.substringBefore('.') }
    }

    /** The settings of a patch that the web's format doesn't have, such as "soundMode". */
    val ownKeys: Set<String> by lazy { settings.keys - web.order.toSet() }

    private val lookKeys: Set<String> = setOf(
      "visualColorMode",
      "visualPalette",
      "visualPaletteName",
      "visualBackgroundFilter",
      "isVisualsEvolving",
      "visualsEvolutionAmount",
      "isEvolutionLinked",
    )

    private val filterIds: Set<String> by lazy {
      Shared.json("look").jsonObject.getValue("filters").jsonArray.map {
        it.jsonObject.getValue("id").jsonPrimitive.content
      }.toSet()
    }

    private val droneStartFields: Map<String, JsonElement> by lazy {
      Shared.json("drones").jsonArray
        .map { it.jsonObject }
        .firstOrNull { it["kind"]?.asJsonString() == "start" }
        ?.get("data") as? JsonObject
        ?: emptyMap()
    }

    /** Whether a patch's setting makes sense to the engine: all of a group or a list, or none of it. */
    fun canRead(key: String, value: JsonElement): Boolean {
      if (key in lookKeys) return canReadLook(key, value)
      val keyParams = settings[key]
      if (keyParams?.firstOrNull()?.effect != null) {
        // An effect's sliders, by name: any names, as on the web.
        val sliders = value as? JsonObject ?: return false
        if (sliders.size > 16) return false
        return sliders.all { (name, at) -> name.length <= 40 && at.asJsonNumber() != null }
      }
      for (p in keyParams.orEmpty()) {
        // Cables and rate are read apart from the Rack dials: older saves have none.
        if ("ack.cables." in p.key || p.key.endsWith("ack.rate")) continue
        val few = key == "fewVoicesOn"
        val listed = (value as? JsonArray)?.size ?: 0
        if (p.count > 1 && listed !in (if (few) 8 else p.lists)..p.lists) return false
        if (p.hasSteps) {
          val voices = value as? JsonArray ?: return false
          val part = p.key.substringAfterLast('.')
          if (!voices.all { ((it as? JsonObject)?.get(part) as? JsonArray)?.size == Parameter.STEPS }) return false
        }
        val switchParam = p.isSwitch
        val limit = if (few) listed else p.count
        for (voice in 0 until limit) {
          val found = found(p, voice, mapOf(key to value)) ?: return false
          if (p.choices.isEmpty()) {
            if (switchParam) {
              if (!found.isJsonBoolean()) return false
            } else {
              if (found.asJsonNumber() == null) return false
            }
          } else {
            // A name for a name, and a number for a score's rows.
            val expectsNumber = p.choices[0].toIntOrNull() != null
            val isString = found.asJsonString() != null
            if (isString == expectsNumber || valueOf(p, voice, mapOf(key to value)) == null) return false
          }
        }
      }
      if (key != SEQUENCE) return true
      val voices = value as? JsonArray ?: return false
      return voices.all { ((it as? JsonObject)?.get("name")?.asJsonString()?.length ?: Int.MAX_VALUE) <= 80 }
    }

    /** Whether a setting has the same values as a patch that doesn't specify it. */
    fun isUsual(key: String, value: JsonElement): Boolean {
      val single = mapOf(key to value)
      return settings[key].orEmpty().all { p ->
        (0 until p.count).all { voice -> given(p, voice, single) == given(p, voice, emptyMap()) }
      }
    }

    /** Where a patch puts a number, falling back to where the web starts it. */
    fun given(p: Parameter, voice: Int, fields: Map<String, JsonElement>): Double =
      valueOf(p, voice, fields) ?: valueOf(p, voice, droneStartFields) ?: p.usual

    /** Extracts the raw element at `p`'s path and voice index, or null when missing or malformed. */
    internal fun found(p: Parameter, voice: Int, fields: Map<String, JsonElement>): JsonElement? {
      var current: JsonElement? = JsonObject(fields)
      val places = when {
        p.hasSteps -> intArrayOf(voice / Parameter.STEPS, voice % Parameter.STEPS)
        p.count > 1 -> intArrayOf(voice)
        else -> IntArray(0)
      }
      var nextPlace = 0
      for (part in p.key.split('.')) {
        current = (current as? JsonObject)?.get(part) ?: return null
        if (current is JsonArray) {
          if (nextPlace >= places.size) return null
          val index = places[nextPlace++]
          if (index >= current.size) return null
          current = current[index]
        }
      }
      return current
    }

    internal fun valueOf(p: Parameter, voice: Int, fields: Map<String, JsonElement>): Double? {
      val chooser = p.effect
      if (chooser != null) {
        // An effect's sliders have names in a patch and numbers in the engine.
        val effect = (valueOf(chooser, 0, fields) ?: chooser.usual).toInt()
        val slider = p.slider(voice, effect) ?: return null
        val sliders = fields[p.key] as? JsonObject
        return sliders?.get(slider.key)?.asJsonNumber() ?: slider.usual
      }
      val element = found(p, voice, fields) ?: return null
      if (p.choices.isNotEmpty()) {
        val name = element.asJsonString() ?: element.asJsonNumber()?.let(::choiceNumberText) ?: return null
        return p.choices.indexOf(name).takeIf { it >= 0 }?.toDouble()
      }
      return element.asJsonNumber() ?: element.asJsonBoolean()?.let { if (it) 1.0 else 0.0 }
    }

    private fun canReadLook(key: String, value: JsonElement): Boolean = when (key) {
      "visualColorMode" -> value.asJsonString() in setOf("preset", "auto")
      "visualPalette" -> {
        val list = value as? JsonArray ?: return false
        list.size in 1..8 && list.all { item -> item.asJsonString()?.let(::isHexColor) == true }
      }
      "visualPaletteName" -> (value.asJsonString()?.length ?: Int.MAX_VALUE) <= 80
      "visualBackgroundFilter" -> value.asJsonString() in filterIds
      "visualsEvolutionAmount" -> value.asJsonNumber() != null
      else -> value.isJsonBoolean()
    }

    private fun isHexColor(text: String): Boolean {
      if (text.length != 7 || text[0] != '#') return false
      for (i in 1 until 7) {
        val c = text[i]
        if (c !in '0'..'9' && c !in 'a'..'f' && c !in 'A'..'F') return false
      }
      return true
    }

    private fun choiceNumberText(number: Double): String =
      if (number == floor(number) && number >= Long.MIN_VALUE.toDouble() && number < Long.MAX_VALUE.toDouble()) {
        number.toLong().toString()
      } else {
        number.toString()
      }
  }
}

/** true or false in a saved patch, not a number. */
internal val Parameter.isSwitch: Boolean
  get() = PatchFormat.web.switches.contains(key) ||
    (PatchFormat.ownKeys.contains(key) && isStepped && choices.isEmpty() && min == 0.0 && max == 1.0)

internal fun JsonElement.asJsonString(): String? =
  if (this is JsonPrimitive && isString) content else null

internal fun JsonElement.isJsonBoolean(): Boolean =
  this is JsonPrimitive && !isString && (content == "true" || content == "false")

internal fun JsonElement.asJsonBoolean(): Boolean? =
  if (isJsonBoolean()) (this as JsonPrimitive).content == "true" else null

internal fun JsonElement.asJsonNumber(): Double? {
  if (this !is JsonPrimitive || isString || this is JsonNull) return null
  if (content == "true" || content == "false") return null
  return content.toDoubleOrNull()?.takeIf { it.isFinite() }
}
