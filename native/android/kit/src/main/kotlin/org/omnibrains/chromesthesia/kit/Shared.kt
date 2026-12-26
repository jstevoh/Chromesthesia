package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

/** The files both apps share, made from the website's source: native/apple/ChromaKit/Sources/ChromaKit/Resources. */
internal object Shared {
  /** `name` as in "legend.json". */
  fun json(name: String): JsonElement = Json.parseToJsonElement(text("$name.json"))
  fun text(file: String): String =
    (Shared::class.java.getResourceAsStream("/chromesthesia/$file") ?: error("the app is missing $file")).use { it.readBytes().decodeToString() }
}
