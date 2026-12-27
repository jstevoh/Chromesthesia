package org.omnibrains.chromesthesia.kit

/** Another engine set as this one is now, at its beginning: for a file made of it while this one plays on. It has no picture yet. */
fun Engine.twin(formulas: Map<Engine.Axis, String>): Engine = Engine(sampleRate).also { twin ->
  twin.together(fresh = true) { for (p in Parameter.all) for (place in 0..<p.count) twin[p, place] = this[p, place] }
  for ((axis, text) in formulas) twin.setFormula(axis, text)
}

/** Quieter and quieter to the end over the last `over` samples, so that a held note's end doesn't click. Left and right in turn. */
fun fade(sound: FloatArray, count: Int, over: Int) {
  val long = minOf(over, count)
  for (nth in 0..<long) for (side in 0..1) sound[(count - long + nth) * 2 + side] *= (long - 1 - nth).toFloat() / long
}
