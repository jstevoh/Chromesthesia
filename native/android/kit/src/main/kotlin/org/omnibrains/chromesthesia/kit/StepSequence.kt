package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.random.Random

/**
 * A sequence of the drone sequencer that the app ships with. `fields` are the patch settings it
 * changes: its tempo, its four voices, and the Rack's dials if they play it.
 */
class StepSequence(
  val name: String,
  val about: String,
  fields: Map<String, JsonElement>,
) {
  val id: String get() = name
  val fields: Map<String, JsonElement> = fields.toMap()

  override fun equals(other: Any?): Boolean = other is StepSequence && other.id == id
  override fun hashCode(): Int = id.hashCode()

  companion object {
    val shipped: List<StepSequence> by lazy {
      contents("sequences").mapNotNull { one ->
        val name = one["name"]?.asJsonString() ?: return@mapNotNull null
        val data = one["data"] as? JsonObject ?: return@mapNotNull null
        StepSequence(
          name = name,
          about = one["description"]?.asJsonString().orEmpty(),
          fields = data,
        )
      }
    }
  }
}

/** The shipped sequence this patch's own was made from. */
val Patch.sequence: StepSequence?
  get() {
    val name = fields["sequencerPreset"]?.asJsonString() ?: return null
    return StepSequence.shipped.firstOrNull { it.name == name }
  }

/** The patch with the name of another sequence and its voice names, after `Engine.play` has loaded it. */
fun Patch.named(after: StepSequence): Patch {
  if (after == sequence) return this
  val next = fields.toMutableMap()
  next["sequencerPreset"] = JsonPrimitive(after.name)
  val renamed = voices(fields, namedAsIn = after.fields)
  if (renamed != null) next[PatchFormat.SEQUENCE] = renamed else next.remove(PatchFormat.SEQUENCE)
  return Patch(id = id, name = name, about = about, trim = trim, fields = next)
}

/** The names of the sequencer's four voices, or the web's defaults where the settings have none. */
fun Patch.Companion.voiceNames(fields: Map<String, JsonElement>): List<String> {
  val start = Drone.start.fields[PatchFormat.SEQUENCE] as? JsonArray
  val voices = fields[PatchFormat.SEQUENCE] as? JsonArray
  return List(4) { nth ->
    val given = (voices?.getOrNull(nth) as? JsonObject)?.get("name")?.asJsonString()
    val usual = (start?.getOrNull(nth) as? JsonObject)?.get("name")?.asJsonString()
    given ?: usual ?: "Voice ${nth + 1}"
  }
}

internal fun voices(fields: Map<String, JsonElement>, namedAsIn: Map<String, JsonElement>): JsonElement? {
  val raw = fields[PatchFormat.SEQUENCE] ?: return null
  val array = raw as? JsonArray ?: return raw
  val objects = array.map { it as? JsonObject ?: return raw }
  val names = Patch.voiceNames(namedAsIn)
  return JsonArray(
    objects.zip(names).map { (voice, name) ->
      JsonObject(voice + ("name" to JsonPrimitive(name)))
    },
  )
}

/**
 * Plays a shipped sequence, matching the web's `applySequencerPreset`. When `after` is null,
 * any swing left over from a scene is cleared.
 */
fun Engine.play(sequence: StepSequence, after: StepSequence?) {
  together {
    for (p in Parameter.all) {
      if (sequence.fields[p.key.substringBefore('.')] == null) continue
      for (place in 0 until p.count) {
        this[p, place] = PatchFormat.given(p, place, sequence.fields)
      }
    }
    if (after == null) this[Parameter.named("droneSequencerSwing")] = 0.0
    this[Parameter.named("isDroneSequencerEnabled")] = 1.0
  }
}

/** A new random pattern in the patch's scale from its root, matching the web's Rand button. */
fun Engine.shuffleSteps(random: Random = Random.Default) {
  val scale = Parameter.named("scaleName")
  val scaleIndex = this[scale].toInt().coerceIn(0, scale.choices.lastIndex)
  // chroma_scale_notes isn't exposed over JNI, so read the identical scale intervals from legend.json.
  val notes = Legend.web.scales[scale.choices[scaleIndex]] ?: listOf(0)
  val root = this[Parameter.named("rootNoteIndex")]
  val isOn = Parameter.named("droneSequencerVoices.steps")
  val odds = Parameter.named("droneSequencerVoices.probability")
  val pitch = Parameter.named("droneSequencerVoices.pitch")
  together {
    for (place in 0 until isOn.count) {
      this[isOn, place] = if (random.nextDouble() > 0.7) 1.0 else 0.0
      this[odds, place] = 0.5 + random.nextDouble() * 0.5
      this[pitch, place] = root + notes[random.nextInt(notes.size)] + random.nextInt(2, 5) * 12
    }
  }
}
