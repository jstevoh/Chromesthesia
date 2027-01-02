package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import java.util.Base64
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Every shipped patch as a file and as a link, damaged by chance (2.85). Each opens or is refused in words, within two seconds;
 * what opens is the same after being saved again, and plays without a number that is none. The chances come from a seed.
 */
class DamagedFilesTest {
  private val chance = Random(285)
  private val strange = listOf("-1e999", "1e308", "null", "[]", "{}", "\"\"", "[[[[]]]]", "{\"a\":".repeat(500), "\u0000", "\\u0000", "NaN", "1f", "true", "\uD800", "99999999999999999999", "\"cos(t)\"", "-0")
  private fun damaged(text: String): String {
    var now = text
    repeat(1 + chance.nextInt(3)) {
      if (now.isEmpty()) return now
      val at = chance.nextInt(now.length)
      val end = (at + 1 + chance.nextInt(40)).coerceAtMost(now.length)
      now = when (chance.nextInt(6)) {
        0 -> now.take(at)
        1 -> now.removeRange(at, end)
        2 -> now.replaceRange(at, at + 1, (32 + chance.nextInt(95)).toChar().toString())
        3 -> now.replaceRange(at, at, now.substring(at, end))
        4 -> now.replaceRange(at, at, strange.random(chance))
        // In the place of a whole value, which leaves the rest readable.
        else -> values.findAll(now).toList().randomOrNull(chance)?.let { now.replaceRange(it.groups[1]!!.range, strange.random(chance)) } ?: now
      }
    }
    return now
  }
  private val values = Regex("""[:,\[](-?[0-9.]+|"[^"]*"|true|false|null)""")

  /** The same value: "0e4" and "0.0" are one number. */
  private fun same(a: JsonElement?, b: JsonElement?): Boolean = when {
    a is JsonObject && b is JsonObject -> a.keys == b.keys && a.keys.all { same(a[it], b[it]) }
    a is JsonArray && b is JsonArray -> a.size == b.size && a.indices.all { same(a[it], b[it]) }
    else -> a == b || a?.asJsonNumber() != null && a.asJsonNumber() == b?.asJsonNumber()
  }

  @Test fun opensOrIsRefusedAndWhatOpensPlays() {
    var opened = 0
    var refused = 0
    var slowest = 0L
    Engine(48_000.0).use { engine ->
      for (patch in Patch.shipped) {
        val file = PatchFile.fromPatch(patch.name, patch.fields)
        val sent = PatchFile.unpacked(Base64.getUrlDecoder().decode(file.link()!!.substringAfter("#patch=1.").dropLast(1)))!!.decodeToString()
        for (nth in 0..<60) {
          val isLink = nth % 2 == 1
          val text = damaged(if (isLink) sent else file.data().decodeToString())
          val began = System.nanoTime()
          val got = try {
            if (isLink) PatchFile.fromLink("#patch=1.${Base64.getUrlEncoder().withoutPadding().encodeToString(PatchFile.packed(text.encodeToByteArray()) ?: continue)}z")
            else PatchFile.fromData(text.encodeToByteArray())
          } catch (_: PatchFile.Problem.Exception) { null } // anything else is the fault this looks for
          if (got == null) { refused++; continue }
          opened++
          val again = PatchFile.fromData(got.data()).fields
          assertEquals(emptyList(), (got.fields.keys + again.keys).filter { !same(got.fields[it], again[it]) }.map { Triple(it, got.fields[it], again[it]) }, "not the same when it was saved")
          got.link()?.let { val far = PatchFile.fromLink(it).fields.filterValues { value -> value != JsonNull }.keys
            // A link leaves out what is null, and those of the app's own settings that stand where they start.
            val told = got.fields.filter { (key, value) -> value != JsonNull && !(key in PatchFormat.ownKeys && PatchFormat.isUsual(key, value)) }.keys
            assertEquals(emptySet(), (told - far) + (far - told), "not the same when it was sent") }
          engine.load(Patch(name = got.name, fields = got.fields))
          val left = FloatArray(512)
          val right = FloatArray(512)
          engine.setPlaying(true)
          engine.render(left, right)
          assertTrue((left + right).all { it.isFinite() }, text)
          slowest = maxOf(slowest, System.nanoTime() - began)
        }
      }
    }
    println("$opened opened, $refused refused, the slowest in ${slowest / 1_000_000} ms")
    assertTrue(slowest < 2_000_000_000, "one took ${slowest / 1_000_000} ms")
    assertTrue(opened > 500 && refused > 500, "$opened opened and $refused refused say little")
  }
}
