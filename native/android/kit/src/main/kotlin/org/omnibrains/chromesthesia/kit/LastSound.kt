package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** The sound the app was left on, to open on again, as the web does (src/patch/deviceStore.ts). */
class LastSound(
  /** The patch as it was loaded or saved, so that the app still knows what was changed since. */
  val patch: Patch,
  /** The same with every control as it was left. */
  val sound: Patch,
  /** The phone's own settings, which no patch has. */
  val device: Map<String, Double>,
) {
  fun data(): ByteArray {
    fun file(patch: Patch) = JsonObject(mapOf(
      "app" to JsonPrimitive("chromesthesia"), "version" to JsonPrimitive(PatchFormat.web.version), "name" to JsonPrimitive(patch.name), "data" to JsonObject(patch.fields),
    ))
    return JsonObject(mapOf("id" to JsonPrimitive(patch.id), "patch" to file(patch), "sound" to file(sound), "device" to JsonObject(device.mapValues { JsonPrimitive(it.value) }))).toString().encodeToByteArray()
  }

  companion object {
    /** As carefully as a patch file: an app of another version may have written it. What makes no sense is left out and the rest still loads. */
    fun read(data: ByteArray): LastSound? {
      val all = PatchFile.json(data) as? JsonObject ?: return null
      val id = all["id"]?.asJsonString() ?: return null
      val shipped = Patch.shipped.firstOrNull { it.id == id }
      fun made(json: JsonElement?): Patch? {
        val file = try { PatchFile.fromJson(json) } catch (_: PatchFile.Problem.Exception) { return null }
        return Patch(id = id, name = shipped?.name ?: file.name, about = shipped?.about.orEmpty(), trim = shipped?.trim, fields = file.fields)
      }
      val sound = made(all["sound"]) ?: return null
      return LastSound(made(all["patch"]) ?: sound, sound, (all["device"] as? JsonObject).orEmpty().mapNotNull { (key, value) -> value.asJsonNumber()?.let { key to it } }.toMap())
    }
  }
}

/** The phone's own settings: the volume and the limiter's ceiling. */
var Engine.device: Map<String, Double>
  get() = PatchFormat.deviceKeys.associateWith { this[Parameter.named(it)] }
  set(values) { for (key in PatchFormat.deviceKeys) values[key]?.let { this[Parameter.named(key)] = it } }
