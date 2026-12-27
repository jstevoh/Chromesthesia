package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.ByteArrayOutputStream
import java.math.BigDecimal
import java.math.MathContext
import java.math.RoundingMode
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.util.Base64
import java.util.zip.DataFormatException
import java.util.zip.Deflater
import java.util.zip.Inflater
import kotlin.math.floor

/**
 * A patch as a file or a link, matching src/patch/patchFile.ts, patchLink.ts and ChromaKit's PatchFile.
 * Inputs may come from anyone: size and nesting depth are checked first, unknown or unreadable settings
 * are left out, and app-only settings travel last in a link under "app" so patches without them match the web.
 */
class PatchFile private constructor(
  val name: String,
  val fields: Map<String, JsonElement>,
  /** The picture it was made on, as JPEG data. A link never has one. */
  val picture: ByteArray? = null,
  /** How many of its settings made no sense here and were left out. */
  val leftOut: Int = 0,
) {
  enum class Problem(val key: String, val words: String) {
    TOO_BIG("tooBig", "That file is too big to be a patch."),
    NOT_A_PATCH("notAPatch", "That isn’t a Chromesthesia patch."),
    OTHER_VERSION("otherVersion", "That patch was made by a different version of Chromesthesia. Update the app, then try again."),
    NOTHING_TO_USE("nothingToUse", "That patch has no settings this version can use."),
    NO_LINK("noLink", "There is no patch in that link."),
    DAMAGED_LINK("damagedLink", "That link is cut short or damaged. Ask for it again, or for the patch as a file.");

    class Exception(val problem: Problem) : RuntimeException(problem.words)
  }

  /** The file, spaced out so that a person can read it. */
  fun data(): ByteArray {
    val entries = linkedMapOf<String, JsonElement>(
      "app" to JsonPrimitive("chromesthesia"),
      "version" to JsonPrimitive(PatchFormat.web.version),
      "name" to JsonPrimitive(name),
      "data" to sortedObject(fields),
    )
    if (picture != null) {
      entries["picture"] = JsonPrimitive(PICTURE_START + Base64.getEncoder().encodeToString(picture))
    }
    return prettyJson.encodeToString(JsonObject.serializer(), sortedObject(entries)).encodeToByteArray()
  }

  /** "Night Drive" becomes `Night Drive.chromesthesia.json`, without what file systems refuse. */
  val fileName: String
    get() {
      val allowed = name.map { if (it in FORBIDDEN_FILE_CHARS) '-' else it }.joinToString("").dropWhile { it == '.' }
      return "${allowed.ifEmpty { "patch" }}.chromesthesia.json"
    }

  /**
   * The link: values in the format's fixed order without their names, raw-deflated after `#`,
   * which a browser never sends to the server.
   */
  fun link(): String? {
    val format = PatchFormat.web
    val values = mutableListOf<JsonElement>(JsonPrimitive(name))
    for (key in format.order) {
      values.add(flat(fields[key], format.nested[key]))
    }
    // Only include app-only settings that differ from where they start, so patches without any match the web.
    val own = linkedMapOf<String, JsonElement>()
    for (key in PatchFormat.ownKeys) {
      val value = fields[key] ?: continue
      if (!PatchFormat.isUsual(key, value)) own[key] = flat(value)
    }
    if (own.isNotEmpty()) values.add(JsonObject(mapOf(OWN_MARK to JsonObject(own))))
    val json = JsonArray(values).toString().encodeToByteArray()
    val packed = packed(json) ?: return null
    val letters = Base64.getUrlEncoder().withoutPadding().encodeToString(packed)
    return "${format.page}$LINK_MARK${format.version}.${letters}z"
  }

  companion object {
    const val MOST_BYTES = 4 * 1024 * 1024
    const val LONGEST_NAME = 60
    private const val MOST_LETTERS = 16_000
    private const val MOST_JSON = 64_000
    private const val MAX_JSON_DEPTH = 64
    private const val OWN_MARK = "app"
    private const val LINK_MARK = "#patch="
    private const val PICTURE_START = "data:image/jpeg;base64,"
    private const val FORBIDDEN_FILE_CHARS = "\\/:*?\"<>|"
    private val prettyJson = Json { prettyPrint = true; prettyPrintIndent = "  " }
    private val adsrNames: List<String>? get() = PatchFormat.web.nested["adsr"]

    fun fromPatch(name: String, fields: Map<String, JsonElement>, picture: ByteArray? = null): PatchFile {
      val cleaned = clean(name)
      return PatchFile(cleaned.ifEmpty { "Untitled" }, fields.toMap(), picture, leftOut = 0)
    }

    /** Reads a patch file from raw bytes, checking byte size and nesting depth before parsing. */
    fun fromData(data: ByteArray): PatchFile {
      if (data.size > MOST_BYTES) throw Problem.Exception(Problem.TOO_BIG)
      val text = decodeUtf8(data) ?: throw Problem.Exception(Problem.NOT_A_PATCH)
      return parseFileText(text)
    }

    /** Reads a patch file from text, checking length and byte size before parsing. */
    fun fromText(text: String): PatchFile {
      if (text.length > MOST_BYTES) throw Problem.Exception(Problem.TOO_BIG)
      val bytes = text.encodeToByteArray()
      if (bytes.size > MOST_BYTES) throw Problem.Exception(Problem.TOO_BIG)
      return parseFileText(text)
    }

    private fun parseFileText(text: String): PatchFile {
      if (!hasSafeDepth(text)) throw Problem.Exception(Problem.NOT_A_PATCH)
      return fromJson(parsed(text) ?: throw Problem.Exception(Problem.NOT_A_PATCH))
    }

    /** Any other file of the app's that may have come from outside, read as carefully as a patch, or null. */
    internal fun json(data: ByteArray): JsonElement? = decodeUtf8(data)?.takeIf(::hasSafeDepth)?.let(::parsed)

    /**
     * JSON as the web and Apple read it, or null. The library's own reader takes any bare word for a value, and
     * Kotlin then takes "1f" and "0x1p3" for numbers: saved again, they made a file that the web can't open.
     */
    private fun parsed(text: String): JsonElement? = try {
      Json.parseToJsonElement(text).takeIf(::isStrict)
    } catch (_: SerializationException) {
      null
    }

    private val jsonNumber = Regex("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?")

    private fun isStrict(element: JsonElement): Boolean = when (element) {
      is JsonObject -> element.values.all(::isStrict)
      is JsonArray -> element.all(::isStrict)
      is JsonNull -> true
      is JsonPrimitive -> element.isString || element.isJsonBoolean() || jsonNumber.matches(element.content)
    }

    /** Whether every number in it is one: "-1e999" is read as minus infinity, and neither the web nor Apple could write that again. */
    internal fun canBeWritten(value: JsonElement): Boolean = when (value) {
      is JsonObject -> value.values.all(::canBeWritten)
      is JsonArray -> value.all(::canBeWritten)
      is JsonNull -> true
      is JsonPrimitive -> value.isString || value.isJsonBoolean() || value.asJsonNumber() != null
    }

    internal fun fromJson(json: JsonElement?): PatchFile {
      val format = PatchFormat.web
      val file = json as? JsonObject ?: throw Problem.Exception(Problem.NOT_A_PATCH)
      if (file["app"]?.asJsonString() != "chromesthesia") throw Problem.Exception(Problem.NOT_A_PATCH)
      val given = file["data"] as? JsonObject ?: throw Problem.Exception(Problem.NOT_A_PATCH)
      val version = file["version"]?.asJsonNumber()
      if (version != format.version.toDouble()) throw Problem.Exception(Problem.OTHER_VERSION)

      val known = PatchFormat.ownKeys + format.order
      val kept = linkedMapOf<String, JsonElement>()
      for ((key, value) in given) {
        if (key !in known || !canBeWritten(value)) continue
        val keep = when {
          value is JsonNull -> key in format.nullable
          key in format.start -> isFormula(value)
          // What the menus show as chosen, "patchName" and the like, is a name or nothing.
          key != "rack" && key in format.nullable -> (value.asJsonString()?.length ?: Int.MAX_VALUE) <= 80
          else -> PatchFormat.canRead(key, value)
        }
        if (keep) kept[key] = value
      }
      if (kept.isEmpty()) throw Problem.Exception(Problem.NOTHING_TO_USE)
      if (JsonObject(kept).toString().encodeToByteArray().size > MOST_JSON) throw Problem.Exception(Problem.TOO_BIG)
      val cleaned = clean(file["name"]?.asJsonString() ?: "")
      val picture = file["picture"]?.asJsonString()
        ?.takeIf { it.startsWith(PICTURE_START) && it.length > PICTURE_START.length }
        ?.let { raw ->
          try {
            Base64.getDecoder().decode(raw.substring(PICTURE_START.length))
          } catch (_: IllegalArgumentException) {
            null
          }
        }
      return PatchFile(
        name = cleaned.ifEmpty { "Untitled" },
        fields = kept,
        picture = picture,
        leftOut = given.size - kept.size,
      )
    }

    /** Reads the first patch link in a text, which may be a whole message. */
    fun fromLink(text: String): PatchFile {
      val mark = text.indexOf(LINK_MARK)
      if (mark < 0) throw Problem.Exception(Problem.NO_LINK)
      val afterMark = mark + LINK_MARK.length
      val rest = text.substring(afterMark, minOf(text.length, afterMark + MOST_LETTERS))
      val version = rest.takeWhile { it in '0'..'9' }
      if (version.isEmpty() || rest.getOrNull(version.length) != '.') throw Problem.Exception(Problem.DAMAGED_LINK)
      if (version.toIntOrNull() != PatchFormat.web.version) throw Problem.Exception(Problem.OTHER_VERSION)
      // The z at the end shows that the link arrived whole.
      val letters = rest.substring(version.length + 1).takeWhile {
        it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' || it == '-' || it == '_'
      }
      if (letters.length <= 1 || !letters.endsWith('z')) throw Problem.Exception(Problem.DAMAGED_LINK)
      val packed = decodeBase64Url(letters.dropLast(1)) ?: throw Problem.Exception(Problem.DAMAGED_LINK)
      val jsonBytes = unpacked(packed) ?: throw Problem.Exception(Problem.DAMAGED_LINK)
      val jsonText = decodeUtf8(jsonBytes) ?: throw Problem.Exception(Problem.DAMAGED_LINK)
      if (!hasSafeDepth(jsonText)) throw Problem.Exception(Problem.DAMAGED_LINK)
      val all = parsed(jsonText) as? JsonArray ?: throw Problem.Exception(Problem.DAMAGED_LINK)
      if (all.isEmpty()) throw Problem.Exception(Problem.DAMAGED_LINK)

      val format = PatchFormat.web
      var values = all.subList(1, all.size)
      val own = ((values.lastOrNull() as? JsonObject)?.get(OWN_MARK) as? JsonObject)
      if (own != null) values = values.subList(0, values.size - 1)
      val fields = linkedMapOf<String, JsonElement>()
      for ((key, value) in format.order.zip(values)) {
        // null is a setting that wasn't sent, except for those that may be null.
        if (value !is JsonNull || key in format.nullable) {
          fields[key] = named(value, format.nested[key])
        }
      }
      if (own != null) {
        for ((key, value) in own) {
          if (key in PatchFormat.ownKeys) fields[key] = value
        }
      }
      return fromJson(
        JsonObject(
          mapOf(
            "app" to JsonPrimitive("chromesthesia"),
            "version" to JsonPrimitive(format.version),
            "name" to all[0],
            "data" to JsonObject(fields),
          ),
        ),
      )
    }

    /** A name fit to show and to save under: no control, surrogate, or direction-changing characters. */
    fun clean(name: String): String {
      val spaced = StringBuilder()
      var i = 0
      var scalars = 0
      while (i < name.length && scalars < 1000) {
        val c = name[i]
        val cp: Int
        if (Character.isHighSurrogate(c) && i + 1 < name.length && Character.isLowSurrogate(name[i + 1])) {
          cp = Character.toCodePoint(c, name[i + 1])
          i += 2
        } else if (Character.isSurrogate(c)) {
          spaced.append(' ')
          i += 1
          scalars += 1
          continue
        } else {
          cp = c.code
          i += 1
        }
        scalars += 1
        spaced.appendCodePoint(if (isBlankOrOdd(cp)) ' '.code else cp)
      }
      val single = spaced.toString().split(' ').filter { it.isNotEmpty() }.joinToString(" ")
      val out = StringBuilder()
      var kept = 0
      var j = 0
      while (j < single.length && kept < LONGEST_NAME) {
        val cp = single.codePointAt(j)
        out.appendCodePoint(cp)
        j += Character.charCount(cp)
        kept += 1
      }
      return out.toString().trim { it == ' ' }
    }

    private fun isBlankOrOdd(cp: Int): Boolean {
      if (cp == 0x200E || cp == 0x200F || cp == 0xFEFF || cp == 0x2028 || cp == 0x2029 || cp == 0x0085) return true
      if (cp in 0x202A..0x202E || cp in 0x2066..0x2069) return true
      val type = Character.getType(cp)
      if (type == Character.CONTROL.toInt() ||
        type == Character.LINE_SEPARATOR.toInt() ||
        type == Character.PARAGRAPH_SEPARATOR.toInt() ||
        type == Character.SPACE_SEPARATOR.toInt()
      ) return true
      return Character.isWhitespace(cp)
    }

    private fun isFormula(value: JsonElement): Boolean {
      val text = value.asJsonString() ?: return false
      if (text.length > 2000 || '\u0000' in text) return false
      return Engine.isFormula(text)
    }

    /** A group becomes its values in order, a list of groups a list of those. */
    private fun flat(value: JsonElement?, names: List<String>? = null): JsonElement = when (value) {
      null, is JsonNull -> JsonNull
      is JsonArray -> JsonArray(value.map { flat(it, names) })
      is JsonObject -> if (names == null) {
        JsonObject(value.mapValues { (_, v) -> flat(v) })
      } else {
        JsonArray(names.map { name -> flat(value[name], if (name == "adsr") adsrNames else null) })
      }
      else -> value.asJsonNumber()?.let(::sixDigits) ?: value
    }

    private fun named(value: JsonElement, names: List<String>?): JsonElement {
      if (names == null || value !is JsonArray) return value
      if (value.firstOrNull() is JsonArray) return JsonArray(value.take(64).map { named(it, names) })
      val group = linkedMapOf<String, JsonElement>()
      for ((name, one) in names.zip(value)) {
        if (one !is JsonNull) group[name] = if (name == "adsr") named(one, adsrNames) else one
      }
      return JsonObject(group)
    }

    /**
     * Six significant digits, matching the web's links: evolution leaves seventeen. From the number's exact value, as
     * JavaScript does it: Java's "%.6g" rounds the shortest way to write it, and so 0.1234565 the other way.
     */
    private fun sixDigits(value: Double): JsonElement {
      if (!value.isFinite()) return JsonNull
      val rounded = BigDecimal(value).round(MathContext(6, RoundingMode.HALF_UP)).toDouble()
      val normalized = if (rounded == 0.0) 0.0 else rounded
      return if (normalized == floor(normalized) && normalized >= Long.MIN_VALUE.toDouble() && normalized < Long.MAX_VALUE.toDouble()) {
        JsonPrimitive(normalized.toLong())
      } else {
        JsonPrimitive(normalized)
      }
    }

    private fun sortedObject(map: Map<String, JsonElement>): JsonObject =
      JsonObject(map.entries.sortedBy { it.key }.associate { (k, v) -> k to sortDeep(v) })

    private fun sortDeep(element: JsonElement): JsonElement = when (element) {
      is JsonObject -> sortedObject(element)
      is JsonArray -> JsonArray(element.map(::sortDeep))
      else -> element
    }

    /** Rejects deeply nested JSON before calling the recursive parser. */
    internal fun hasSafeDepth(text: String): Boolean {
      var depth = 0
      var inString = false
      var escaped = false
      for (c in text) {
        if (inString) {
          if (escaped) {
            escaped = false
          } else if (c == '\\') {
            escaped = true
          } else if (c == '"') {
            inString = false
          }
        } else {
          when (c) {
            '"' -> inString = true
            '{', '[' -> if (++depth > MAX_JSON_DEPTH) return false
            '}', ']' -> if (--depth < 0) return false
          }
        }
      }
      return true
    }

    private fun decodeUtf8(bytes: ByteArray): String? = try {
      Charsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT)
        .decode(ByteBuffer.wrap(bytes))
        .toString()
    } catch (_: CharacterCodingException) {
      null
    }

    private fun decodeBase64Url(letters: String): ByteArray? = try {
      Base64.getUrlDecoder().decode(letters).takeIf { it.isNotEmpty() }
    } catch (_: IllegalArgumentException) {
      null
    }

    /** Raw deflate, matching the web's CompressionStream('deflate-raw'). */
    internal fun packed(json: ByteArray): ByteArray? {
      if (json.isEmpty()) return null
      val deflater = Deflater(Deflater.DEFAULT_COMPRESSION, true)
      return try {
        deflater.setInput(json)
        deflater.finish()
        val buffer = ByteArray(4096)
        val out = ByteArrayOutputStream()
        while (!deflater.finished()) {
          val count = deflater.deflate(buffer)
          if (out.size() + count > MOST_JSON) return null
          out.write(buffer, 0, count)
        }
        out.toByteArray().takeIf { it.isNotEmpty() }
      } finally {
        deflater.end()
      }
    }

    /** Only so many bytes out: a few letters can unfold into gigabytes. */
    internal fun unpacked(data: ByteArray): ByteArray? {
      if (data.isEmpty()) return null
      val inflater = Inflater(true)
      return try {
        // One dummy byte guards against zlib's nowrap optimization edge case; consuming it means input was truncated.
        inflater.setInput(data.copyOf(data.size + 1))
        val buffer = ByteArray(4096)
        val out = ByteArrayOutputStream()
        while (!inflater.finished()) {
          val count = inflater.inflate(buffer)
          if (count == 0) {
            if (inflater.needsInput() || inflater.needsDictionary()) return null
            continue
          }
          if (out.size() + count > MOST_JSON) return null
          out.write(buffer, 0, count)
        }
        if (inflater.remaining == 0 || out.size() == 0) null else out.toByteArray()
      } catch (_: DataFormatException) {
        null
      } finally {
        inflater.end()
      }
    }
  }
}
