package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonPrimitive
import java.io.ByteArrayOutputStream
import java.util.Base64
import java.util.zip.Deflater
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PatchFileTest {
  private fun rawDeflate(bytes: ByteArray): ByteArray {
    val deflater = Deflater(Deflater.DEFAULT_COMPRESSION, true)
    return try {
      deflater.setInput(bytes)
      deflater.finish()
      val buf = ByteArray(4096)
      val out = ByteArrayOutputStream()
      while (!deflater.finished()) {
        val n = deflater.deflate(buf)
        out.write(buf, 0, n)
      }
      out.toByteArray()
    } finally {
      deflater.end()
    }
  }

  private fun assertProblem(expected: PatchFile.Problem, block: () -> Unit) {
    val error = assertFailsWith<PatchFile.Problem.Exception>(block = block)
    assertEquals(expected, error.problem)
  }

  @Test
  fun fileRoundTripWithPictureAndStrictPictureCheck() {
    val picture = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(), 1, 2, 3)
    val fields = mapOf("bpm" to JsonPrimitive(96), "soundMode" to JsonPrimitive("landscape"))
    val bytes = PatchFile.fromPatch("Night/Drive", fields, picture).data()
    val back = PatchFile.fromData(bytes)
    assertEquals("Night/Drive", back.name)
    assertEquals("Night-Drive.chromesthesia.json", back.fileName)
    assertEquals(fields, back.fields)
    assertContentEquals(picture, back.picture)
    assertEquals(0, back.leftOut)

    val emptyPic = """{"app":"chromesthesia","version":1,"name":"x","data":{"bpm":90},"picture":"data:image/jpeg;base64,"}"""
    assertNull(PatchFile.fromText(emptyPic).picture)
    val remotePic = """{"app":"chromesthesia","version":1,"name":"x","data":{"bpm":90},"picture":"https://example.com/a.jpg"}"""
    assertNull(PatchFile.fromText(remotePic).picture)
  }

  @Test
  fun appOnlySettingsTravelUnderAppOnlyWhenNotUsual() {
    val plain = PatchFile.fromPatch("Plain", mapOf("bpm" to JsonPrimitive(120), "soundMode" to JsonPrimitive("points")))
    val plainLink = assertNotNull(plain.link())
    val plainJson = String(assertNotNull(PatchFile.unpacked(Base64.getUrlDecoder().decode(plainLink.substringAfter("#patch=1.").dropLast(1)))))
    assertTrue(!plainJson.contains("\"app\""))

    val landscape = mapOf(
      "bpm" to JsonPrimitive(120),
      "soundMode" to JsonPrimitive("landscape"),
      "landscapeReach" to JsonPrimitive(0.6123456789),
      "scoreRows" to JsonPrimitive(256),
    )
    val link = assertNotNull(PatchFile.fromPatch("Scene", landscape).link())
    val back = PatchFile.fromLink(link)
    assertEquals(JsonPrimitive("landscape"), back.fields["soundMode"])
    assertEquals(JsonPrimitive(0.612346), back.fields["landscapeReach"])
    assertEquals(JsonPrimitive(256), back.fields["scoreRows"])
    assertEquals(0, back.leftOut)

    val usualScoreRows = PatchFile.fromPatch("Usual", mapOf("scoreRows" to JsonPrimitive(128)))
    val usualLink = assertNotNull(usualScoreRows.link())
    val usualJson = String(assertNotNull(PatchFile.unpacked(Base64.getUrlDecoder().decode(usualLink.substringAfter("#patch=1.").dropLast(1)))))
    assertTrue(!usualJson.contains("\"app\""))
  }

  @Test
  fun rejectsStrictTypeMismatchesAndNonFiniteNumbers() {
    assertProblem(PatchFile.Problem.OTHER_VERSION) {
      PatchFile.fromText("""{"app":"chromesthesia","version":"1","name":"x","data":{"bpm":90}}""")
    }
    assertProblem(PatchFile.Problem.OTHER_VERSION) {
      PatchFile.fromText("""{"app":"chromesthesia","version":true,"name":"x","data":{"bpm":90}}""")
    }
    val mixed = """{"app":"chromesthesia","version":1,"name":"x","data":{"bpm":90,"isScaleLocked":1,"baseFreq":true,"glide":"0.1","scoreRows":"128","freqMod":1e9999}}"""
    val opened = PatchFile.fromText(mixed)
    assertEquals(setOf("bpm"), opened.fields.keys)
    assertEquals(5, opened.leftOut)

    val scoreFloat = PatchFile.fromText("""{"app":"chromesthesia","version":1,"name":"x","data":{"scoreRows":128.0}}""")
    assertEquals(setOf("scoreRows"), scoreFloat.fields.keys)
  }

  @Test
  fun rejectsDeflateBombTruncatedStreamAndBadUtf8() {
    val bomb = rawDeflate(ByteArray(5 * 1024 * 1024) { ' '.code.toByte() })
    assertNull(PatchFile.unpacked(bomb))
    val bombLink = "https://chromesthesia.web.app/#patch=1.${Base64.getUrlEncoder().withoutPadding().encodeToString(bomb)}z"
    assertProblem(PatchFile.Problem.DAMAGED_LINK) { PatchFile.fromLink(bombLink) }

    val valid = rawDeflate("""["Test"]""".encodeToByteArray())
    assertNull(PatchFile.unpacked(valid.copyOf(valid.size - 1)))
    assertProblem(PatchFile.Problem.NOT_A_PATCH) { PatchFile.fromData(byteArrayOf(0xFF.toByte(), 0xFE.toByte())) }
  }

  @Test
  fun depthCheckIgnoresBracketsInsideStringsAndRejectsDeepNesting() {
    assertTrue(PatchFile.hasSafeDepth("""{"name":"[[[\\\"}}}","data":{"bpm":90}}"""))
    assertTrue(!PatchFile.hasSafeDepth("[".repeat(100_000) + "]".repeat(100_000)))
    assertProblem(PatchFile.Problem.NOT_A_PATCH) {
      PatchFile.fromText("[".repeat(100_000) + "]".repeat(100_000))
    }
  }

  @Test
  fun cleanCountsCodePointsAndNormalizesUnicodeWhitespace() {
    val emoji = "\uD83C\uDFB5"
    assertEquals(60, PatchFile.clean(emoji.repeat(70)).codePointCount(0, PatchFile.clean(emoji.repeat(70)).length))
    assertEquals("a b", PatchFile.clean("\u202E a\u00A0\t\u200Fb \uFEFF"))
    assertEquals("", PatchFile.clean("\uD800"))
  }

  @Test
  fun negativeZeroRoundsToZeroInLinks() {
    val file = PatchFile.fromPatch("Zero", mapOf("droneLfoFreq" to JsonPrimitive(-0.0)))
    val link = assertNotNull(file.link())
    val raw = String(assertNotNull(PatchFile.unpacked(Base64.getUrlDecoder().decode(link.substringAfter("#patch=1.").dropLast(1)))))
    assertTrue(!raw.contains("-0"))
  }
}
