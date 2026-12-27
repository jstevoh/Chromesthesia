package org.omnibrains.chromesthesia.kit.ask

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.omnibrains.chromesthesia.kit.fault

/** The browser, drones and sequences, asked by scripts/android-kit-check.mjs. Not built yet. */
internal fun askPatches(question: JsonObject): JsonElement = fault("not built yet: ${question["ask"]}")
