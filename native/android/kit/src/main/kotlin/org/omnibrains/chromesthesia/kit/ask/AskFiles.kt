package org.omnibrains.chromesthesia.kit.ask

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.omnibrains.chromesthesia.kit.PatchFile
import org.omnibrains.chromesthesia.kit.fault

/** One question of scripts/android-kit-check.mjs, whose top says how they look. */
internal fun askFiles(question: JsonObject): JsonElement = when (question.getValue("ask").jsonPrimitive.content) {
  "file" -> opened { PatchFile.fromText(question.getValue("text").jsonPrimitive.content) }
  "link" -> opened { PatchFile.fromLink(question.getValue("text").jsonPrimitive.content) }
  "make" -> {
    val name = question.getValue("name").jsonPrimitive.content
    val fields = question.getValue("fields").jsonObject
    val link = PatchFile.fromPatch(name, fields).link() ?: return fault("could not make link")
    buildJsonObject { put("link", link) }
  }
  "name" -> {
    val cleaned = PatchFile.clean(question.getValue("text").jsonPrimitive.content)
    buildJsonObject {
      put("name", cleaned)
      put("file", PatchFile.fromPatch(cleaned, emptyMap()).fileName)
    }
  }
  else -> fault("no such question")
}

private inline fun opened(read: () -> PatchFile): JsonElement = try {
  val file = read()
  buildJsonObject {
    put("name", file.name)
    put("leftOut", file.leftOut)
    put("fields", JsonObject(file.fields))
  }
} catch (e: PatchFile.Problem.Exception) {
  JsonObject(mapOf("problem" to JsonPrimitive(e.problem.key)))
}
