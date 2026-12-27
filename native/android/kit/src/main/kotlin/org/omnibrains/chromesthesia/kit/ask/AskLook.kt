package org.omnibrains.chromesthesia.kit.ask

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.omnibrains.chromesthesia.kit.fault

/** The look and the points, asked by scripts/android-kit-check.mjs. Not built yet. */
internal fun askLook(question: JsonObject): JsonElement = fault("not built yet: ${question["ask"]}")
