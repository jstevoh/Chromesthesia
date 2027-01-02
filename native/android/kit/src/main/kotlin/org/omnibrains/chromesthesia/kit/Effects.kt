package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * One of the four places in the chain of effects, with the menu of what can stand in it. The words are the web's
 * (scripts/native/resources.mjs writes effects.json), the order is the engine's. After Effects.swift.
 */
data class EffectSlot(val id: String, val name: String, val effects: List<Effect>) {
  /** `sliders` are their names, in the engine's order. */
  data class Effect(val id: String, val name: String, val about: String, val sliders: List<String>)

  /** The parameter that chooses the effect, by its number; 0 is none. */
  val chooser: Parameter get() = Parameter.named(id + "Effect")
  val sliders: Parameter get() = Parameter.named(id + "Params")

  companion object {
    /** The scanner's, in the order the sound passes them. */
    val all: List<EffectSlot> by lazy {
      fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content
      Shared.json("effects").jsonArray.map { it.jsonObject }.map { slot ->
        EffectSlot(slot.text("id"), slot.text("name"), slot.getValue("effects").jsonArray.map { it.jsonObject }.map { effect ->
          Effect(effect.text("id"), effect.text("name"), effect.text("about"), effect.getValue("sliders").jsonArray.map { it.jsonPrimitive.content })
        })
      }
    }
    /** The drone's own, with the same menus. */
    val drone: List<EffectSlot> by lazy { all.map { it.copy(id = "drone${it.name}") } }
    /** The drone sequencer's. */
    val sequencer: List<EffectSlot> by lazy { all.map { it.copy(id = "seq${it.name}") } }
  }
}

/** Puts another effect in a slot, its sliders where they usually are, as the web does. The one that is there already keeps its own. */
fun Engine.choose(effect: Int, slot: EffectSlot) {
  val chooser = slot.chooser
  val sliders = slot.sliders
  if (this[chooser].toInt() == effect) return
  together {
    this[chooser] = effect.toDouble()
    for (nth in 0..<sliders.count) this[sliders, nth] = sliders.slider(nth, effect)?.usual ?: sliders.usual
  }
}
