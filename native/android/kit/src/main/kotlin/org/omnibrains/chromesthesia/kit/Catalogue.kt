package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonObject
import java.text.Normalizer
import java.util.Locale

private val instruments = listOf("fold" to "Fold", "ladder" to "Ladder", "string" to "String", "bell" to "Bell")
private const val LANDSCAPE = "Landscape patches, only in the app"
private const val SCORE = "Score patches, only in the app"
private const val COLOR = "Color patches, only in the app"
private const val MOTION = "Motion and texture patches, only in the app"
private const val FREE = "Classic patches, free-flowing"
private const val STEPS = "Classic patches, in steps"
/** The ones made to be heard first (2.87). */
private const val START = "Start here"
private val groupOrder = listOf(START, LANDSCAPE, SCORE, COLOR, MOTION) +
  instruments.map { "Rack patches, ${it.second}" } +
  listOf(FREE, STEPS)
private val combiningMarks = Regex("\\p{M}+")

/** Where a patch stands in the browser, matching src/browser/catalogue.ts and Catalogue.swift. */
val Patch.group: String get() = if (isShowpiece) START else kind

/** The heading for what it plays. One to start with is still found by it: who types "rack" wants all of them. */
private val Patch.kind: String
  get() = when {
    fields["soundMode"]?.asJsonString() == "landscape" -> LANDSCAPE
    fields["soundMode"]?.asJsonString() == "score" -> SCORE
    fields["soundMode"]?.asJsonString() == "colour" -> COLOR
    fields["playOnMotion"]?.asJsonBoolean() == true || followsSurface -> MOTION
    else -> {
      val model = (fields["rack"] as? JsonObject)?.get("model")?.asJsonString()
      val instrument = instruments.firstOrNull { it.first == model }?.second
      when {
        instrument != null -> "Rack patches, $instrument"
        fields["isSequencerEnabled"]?.asJsonBoolean() == true -> STEPS
        else -> FREE
      }
    }
  }

/** The Rack instruments this patch plays, if any. */
val Patch.plays: String
  get() {
    val rack = fields["rack"] as? JsonObject ?: return ""
    val used = listOf(rack["model"]?.asJsonString(), rack["bed"]?.asJsonString())
    return instruments.filter { it.first in used }.joinToString(", ") { it.second }
  }

/** Every word typed, anywhere in the name, description, heading, or instruments, ignoring case and accents. */
fun Patch.matches(search: String): Boolean {
  val text = folded("$name $about $group $kind $plays")
  return words(search).all { folded(it) in text }
}

/** The shipped ones as the browser lists them, to step through. */
val Patch.Companion.inOrder: List<Patch> by lazy { Patch.grouped(Patch.shipped).flatMap { it.second } }

/** Patches under their headings: the ones to start with, the app's own, then the web's in its order. */
fun Patch.Companion.grouped(patches: List<Patch>): List<Pair<String, List<Patch>>> {
  val all = patches.groupBy { it.group }
  return groupOrder.mapNotNull { heading -> all[heading]?.let { heading to it } }
}

private fun folded(text: String): String =
  combiningMarks.replace(Normalizer.normalize(text, Normalizer.Form.NFD), "").lowercase(Locale.ROOT)

private fun words(text: String): List<String> {
  val out = mutableListOf<String>()
  val current = StringBuilder()
  for (c in text) {
    if (c.isWhitespace()) {
      if (current.isNotEmpty()) {
        out.add(current.toString())
        current.setLength(0)
      }
    } else {
      current.append(c)
    }
  }
  if (current.isNotEmpty()) out.add(current.toString())
  return out
}
