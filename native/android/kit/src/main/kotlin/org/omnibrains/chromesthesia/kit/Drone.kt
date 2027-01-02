package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** A drone the app ships with. `fields` are the patch settings it changes. */
class Drone(
  val kind: Kind,
  val name: String,
  val about: String,
  /** What brings it to the level of the others, in dB. */
  val trim: Double,
  fields: Map<String, JsonElement>,
) {
  /**
   * A preset sets the drone's sound alone; a scene also brings its volume, bass, room and sequence.
   * The start entry is what plays before any drone is chosen.
   */
  enum class Kind(val wire: String) {
    START("start"),
    PRESET("preset"),
    SCENE("scene"),
  }

  val fields: Map<String, JsonElement> = fields.toMap()
  val id: String get() = "${kind.wire}:$name"

  override fun equals(other: Any?): Boolean = other is Drone && other.id == id
  override fun hashCode(): Int = id.hashCode()

  companion object {
    private val all: List<Drone> by lazy {
      contents("drones").mapNotNull { one ->
        val kindText = one["kind"]?.asJsonString() ?: return@mapNotNull null
        val kind = Kind.entries.firstOrNull { it.wire == kindText } ?: return@mapNotNull null
        val name = one["name"]?.asJsonString() ?: return@mapNotNull null
        val data = one["data"] as? JsonObject ?: return@mapNotNull null
        Drone(
          kind = kind,
          name = name,
          about = one["description"]?.asJsonString().orEmpty(),
          trim = one["trim"]?.asJsonNumber() ?: 0.0,
          fields = data,
        )
      }
    }

    /** Those to choose from: presets, then scenes. */
    val shipped: List<Drone> by lazy { all.filter { it.kind != Kind.START } }

    internal val start: Drone by lazy {
      all.firstOrNull { it.kind == Kind.START } ?: Drone(Kind.START, "", "", 0.0, emptyMap())
    }
  }
}

/** The drone's switch and its sequencer's. */
internal val droneSwitches: Set<String> = setOf("isDroneEnabled", "isDroneSequencerEnabled")

/** Sequencer effect slot prefixes come from the shared effects menu so nothing is listed twice. */
private val sequencerEffectSlotIds: List<String> by lazy {
  contents("effects").mapNotNull { it["name"]?.asJsonString()?.let { name -> "seq$name" } }
}

/** Whether a setting belongs to the drone or its sequencer (`sequenceLength` is the scanner's). */
internal fun isDrones(key: String): Boolean =
  key.contains("drone", ignoreCase = true) ||
    key.startsWith("sequencer") ||
    key == "isSequencerGenerative" ||
    key == "seqRack" ||
    sequencerEffectSlotIds.any { key.startsWith(it) }

/** The shipped drone this patch's own was made from: a preset, or else a scene. */
val Patch.drone: Drone?
  get() {
    val kind = if (fields["dronePreset"]?.asJsonString() != null) Drone.Kind.PRESET else Drone.Kind.SCENE
    val name = fields[if (kind == Drone.Kind.PRESET) "dronePreset" else "dronePatch"]?.asJsonString() ?: return null
    return Drone.shipped.firstOrNull { it.kind == kind && it.name == name }
  }

/** The patch with the name of another drone, after `Engine.play` has loaded it. */
fun Patch.named(after: Drone): Patch {
  if (after == drone && !(after.kind == Drone.Kind.SCENE && sequence != null)) return this
  val next = fields.toMutableMap()
  next["dronePreset"] = if (after.kind == Drone.Kind.PRESET) JsonPrimitive(after.name) else JsonNull
  next["dronePatch"] = if (after.kind == Drone.Kind.SCENE) JsonPrimitive(after.name) else JsonNull
  if (after.kind == Drone.Kind.SCENE) {
    // A scene brings its own sequence and voice names.
    next["sequencerPreset"] = JsonNull
    val renamed = voices(fields, namedAsIn = after.fields)
    if (renamed != null) next[PatchFormat.SEQUENCE] = renamed else next.remove(PatchFormat.SEQUENCE)
  }
  return Patch(id = id, name = name, about = about, trim = trim, fields = next)
}

/**
 * A shipped patch is the scanner's alone: it turns the drone and its sequencer off while keeping
 * their settings, so one tap brings them back. A saved or opened patch keeps its own drone, and so does a
 * showpiece, whose drums and bass are half of the piece.
 */
fun Patch.keepingDrone(of: Patch): Patch {
  if (Patch.shipped.none { it.id == id } || fields.keys.any(::isDrones)) return this
  val drones = of.fields.filter { (key, _) -> isDrones(key) && key !in droneSwitches }
  return Patch(id = id, name = name, about = about, trim = trim, fields = fields + drones)
}

/** Switches the drone on, or off together with its sequencer. */
fun Engine.setDrone(isOn: Boolean) {
  together {
    val keys = if (isOn) listOf("isDroneEnabled") else droneSwitches
    for (key in keys) {
      Parameter.find(key)?.let { this[it] = if (isOn) 1.0 else 0.0 }
    }
  }
}

/**
 * Plays a shipped drone, matching the web's `applyDronePreset` and `applyDronePatch`. What `after`
 * brought and this drone omits is reset (a scene's volume, bass and room, and either's LFO or
 * saturation); what was set by hand stays.
 */
fun Engine.play(drone: Drone, after: Drone?) {
  val gone = mutableSetOf<String>()
  if (drone.kind == Drone.Kind.PRESET) {
    val wasScene = after?.kind == Drone.Kind.SCENE
    if (wasScene) gone.add("droneMasterVolume")
    // A Rack drone brings its own bass and room.
    if (wasScene || drone.fields["droneRack"] != null) {
      gone.add("droneSubAmount")
      gone.add("droneReverbSend")
    }
    for (key in listOf("droneLfoAmount", "droneSaturation")) {
      if (drone.fields[key] == null && after?.fields?.get(key) != null) gone.add(key)
    }
  }
  together {
    for (p in Parameter.all) {
      val setting = p.key.substringBefore('.')
      if (drone.fields[setting] == null && setting !in gone) continue
      for (voice in 0 until p.count) {
        this[p, voice] = PatchFormat.given(p, voice, drone.fields)
      }
    }
    this[Parameter.named("droneTrim")] = drone.trim
    if (drone.kind == Drone.Kind.PRESET) this[Parameter.named("isDroneEnabled")] = 1.0
  }
}
