package org.omnibrains.chromesthesia.kit.ask

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.omnibrains.chromesthesia.kit.fault

/** One question of scripts/android-kit-check.mjs, whose top says how they look. Not built yet: plan/2.51.md. */
internal fun askLegend(question: JsonObject): JsonElement = fault("not built: ${question["ask"]}")
