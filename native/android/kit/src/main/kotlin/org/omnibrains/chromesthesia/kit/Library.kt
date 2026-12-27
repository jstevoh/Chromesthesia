package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.File
import java.io.IOException
import java.nio.file.FileSystemException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.UUID

/**
 * The patches a person saved, and the ones with a star: a folder on this phone, whose files are the Apple app's. Each patch is
 * a file of its own, a patch file with two things more: its id and when it changed. A deleted one leaves a mark behind, so that
 * once devices agree with each other none brings it back. After Library.swift, without its cloud. For one thread.
 */
class Library(private val folder: File, private val now: () -> Double = { System.currentTimeMillis() / 1000.0 }) {
  class Full : Exception("There is room for $MOST patches. Delete one first.")
  class Disk(why: String) : Exception("It could not be saved: $why")
  /** `replaced` is the one of the same name that was there. */
  data class Saved(val saved: Patch, val replaced: Patch?)

  /** The newest first. */
  var patches: List<Patch> = emptyList()
    private set
  /** Ids of patches with a star. */
  val stars: Set<String> get() = starred.filterValues { it.isOn }.keys

  private class Star(val isOn: Boolean, val changed: Double)
  private val entries = mutableMapOf<String, JsonObject>()
  private val starred = mutableMapOf<String, Star>()

  init {
    folder.mkdirs()
    for (file in folder.listFiles().orEmpty()) {
      val json = try { PatchFile.json(file.readBytes()) } catch (_: IOException) { null } as? JsonObject ?: continue
      if (!PatchFile.canBeWritten(json)) continue
      if (file.name == STARS) for ((id, star) in json) {
        val its = star as? JsonObject ?: continue
        starred[id] = Star(isOn = (its["on"] as? JsonPrimitive)?.content == "true", changed = changed(its))
      } else id(json)?.takeIf { file.name == "$it.json" }?.let { entries[it] = json }
    }
    val marks = entries.filterValues { "deleted" in it }.entries.sortedByDescending { changed(it.value) }.map { it.key }
    for (id in marks.drop(MOST_MARKS)) { entries.remove(id); file(id).delete() }
    refresh()
  }

  // Saving

  /** Saves under a name, over a patch of the same name. */
  fun save(patch: Patch, name: String): Saved {
    val called = PatchFile.clean(name).ifEmpty { nextName }
    val old = patches.firstOrNull { it.id == patch.id && it.name == called } ?: patches.firstOrNull { it.name == called }
    if (old == null && patches.size >= MOST) throw Full()
    return Saved(keep(Patch(id = old?.id ?: UUID.randomUUID().toString().uppercase(), name = called, fields = patch.fields)), old)
  }
  /** Saves beside what is there, under a name nothing has yet, unless the same sound is there already. */
  fun saveBeside(patch: Patch, name: String): Patch {
    patches.firstOrNull { isSame(JsonObject(it.fields), JsonObject(patch.fields)) }?.let { return it }
    val clean = PatchFile.clean(name)
    val names = patches.map { it.name }
    return save(patch, generateSequence(2) { it + 1 }.map { "$clean $it" }.let { sequenceOf(clean) + it }.first { it !in names }).saved
  }
  /** "My patch 1", or the next number that is free. */
  val nextName: String get() = patches.map { it.name }.let { names -> generateSequence(1) { it + 1 }.map { "My patch $it" }.first { it !in names } }

  fun rename(patch: Patch, name: String): Patch {
    val clean = PatchFile.clean(name)
    return if (clean.isEmpty() || clean == patch.name) patch else keep(Patch(id = patch.id, name = clean, fields = patch.fields))
  }
  fun delete(patch: Patch) {
    put(patch.id, JsonObject(mapOf("id" to JsonPrimitive(patch.id), "changed" to JsonPrimitive(after(patch.id)), "deleted" to JsonPrimitive(true))))
    refresh()
  }
  /** Puts back a patch as it was: one deleted, replaced or renamed. */
  fun putBack(patch: Patch): Patch = keep(patch)

  /** A star that can't be written holds until the app is closed. */
  fun setStar(on: Boolean, id: String) {
    starred[id] = Star(on, maxOf(now(), (starred[id]?.changed ?: 0.0) + 0.001))
    try { write(STARS, JsonObject(starred.mapValues { (_, star) -> JsonObject(mapOf("on" to JsonPrimitive(star.isOn), "changed" to JsonPrimitive(star.changed))) })) } catch (_: IOException) {}
  }

  private fun keep(patch: Patch): Patch {
    put(patch.id, JsonObject(mapOf(
      "app" to JsonPrimitive("chromesthesia"), "version" to JsonPrimitive(PatchFormat.web.version), "id" to JsonPrimitive(patch.id),
      "changed" to JsonPrimitive(after(patch.id)), "name" to JsonPrimitive(patch.name), "data" to JsonObject(patch.fields),
    )))
    refresh()
    return patches.firstOrNull { it.id == patch.id } ?: patch
  }
  /** Now, and later than its last change even if the phone's clock was set back. */
  private fun after(id: String) = maxOf(now(), changed(entries[id]) + 0.001)

  private fun put(id: String, entry: JsonObject) {
    try { write(file(id).name, entry) } catch (e: IOException) {
      // The path in front of it says nothing to a person.
      throw Disk((e as? FileSystemException)?.reason ?: e.message?.substringAfterLast(": ") ?: "the phone gave no reason")
    }
    entries[id] = entry
  }
  /** Whole or not at all. */
  private fun write(name: String, json: JsonObject) {
    val new = File(folder, "$name.new")
    try {
      new.writeText(json.toString())
      Files.move(new.toPath(), File(folder, name).toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
    } catch (e: IOException) { new.delete(); throw e }
  }
  private fun file(id: String) = File(folder, "$id.json")

  /** One from a newer version of the app is kept, and shown once this one is updated. */
  private fun refresh() {
    val day = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).withZone(ZoneId.systemDefault())
    patches = entries.values.sortedByDescending(::changed).mapNotNull { entry ->
      val fields = entry["data"] as? JsonObject
      val name = entry["name"]?.asJsonString()
      if (fields == null || name == null || entry["version"]?.asJsonNumber() != PatchFormat.web.version.toDouble()) return@mapNotNull null
      Patch(id = id(entry), name = name, about = "Saved ${day.format(Instant.ofEpochMilli((changed(entry) * 1000).toLong()))}", fields = fields)
    }
  }

  companion object {
    const val MOST = 200
    /** Marks of deleted patches to keep: as many as the Apple app, whose iCloud holds 1,024 things. */
    const val MOST_MARKS = 400
    private const val STARS = "stars.json"

    private fun changed(entry: JsonObject?): Double = entry?.get("changed")?.asJsonNumber() ?: 0.0
    /** A UUID in capitals and nothing else: it is also the name of a file. */
    private fun id(entry: JsonObject): String? = entry["id"]?.asJsonString()?.takeIf { given ->
      try { UUID.fromString(given).toString().uppercase() == given } catch (_: IllegalArgumentException) { false }
    }
    /** 90 is 90.0. */
    private fun isSame(a: JsonElement?, b: JsonElement?): Boolean = when {
      a is JsonObject && b is JsonObject -> a.keys == b.keys && a.keys.all { isSame(a[it], b[it]) }
      a is JsonArray && b is JsonArray -> a.size == b.size && a.indices.all { isSame(a[it], b[it]) }
      else -> a == b || a?.asJsonNumber()?.let { it == b?.asJsonNumber() } == true
    }
  }
}
