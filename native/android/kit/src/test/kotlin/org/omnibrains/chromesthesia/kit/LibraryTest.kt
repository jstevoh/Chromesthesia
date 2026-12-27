package org.omnibrains.chromesthesia.kit

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import java.io.File
import java.nio.file.Files
import java.util.UUID
import kotlin.math.abs
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** After LibraryTests.swift and the last part of FilesTests.swift, without what belongs to iCloud. */
class LibraryTest {
  private val folder: File = Files.createTempDirectory("chroma-library").toFile()
  private var clock = 1000.0
  private fun open() = Library(folder) { clock += 1; clock }
  private fun patch(name: String, bpm: Int) = Patch(name = name, fields = mapOf("bpm" to JsonPrimitive(bpm)))
  private val one = patch("One", 90)
  private val two = Patch(name = "Two", fields = mapOf("bpm" to JsonPrimitive(120), "rack" to JsonNull))
  private val Library.names get() = patches.map { it.name }

  @AfterTest fun clear() { folder.deleteRecursively() }

  @Test fun keepsPatchesByName() {
    var library = open()
    assertEquals("Night Drive", library.save(one, "  Night\n Drive ").saved.name)
    library.save(two, "")
    assertEquals(listOf("My patch 1", "Night Drive"), library.names)
    assertEquals("My patch 2", library.nextName)
    library = open()
    assertEquals(listOf("My patch 1", "Night Drive"), library.names, "after the app was closed")
    assertTrue(library.patches[0].fields.containsKey("rack") && library.patches[0].fields["rack"] == JsonNull, "no rack is a setting too")

    val (saved, replaced) = library.save(two, "Night Drive")
    assertEquals(JsonPrimitive(90), replaced?.fields?.get("bpm"))
    assertEquals(JsonPrimitive(120), saved.fields["bpm"])
    assertEquals(replaced?.id, saved.id)
    assertEquals(2, library.patches.size)
    library.putBack(replaced!!)
    assertEquals(JsonPrimitive(90), library.patches[0].fields["bpm"], "a replaced patch comes back")

    val gone = library.patches[0]
    library.delete(gone)
    assertEquals(listOf("My patch 1"), library.names)
    assertEquals(listOf("My patch 1"), open().names, "deleted for good")
    library.putBack(gone)
    library = open()
    assertEquals(listOf("Night Drive", "My patch 1"), library.names, "a deleted patch comes back")
    library.rename(library.patches[0], "Day Drive")
    assertEquals(listOf("Day Drive", "My patch 1"), library.names)
    assertEquals("My patch 1", library.saveBeside(two, "Day Drive").name, "the same sound is there already")
    assertEquals("Day Drive 2", library.saveBeside(patch("", 77), "Day Drive").name)
  }

  @Test fun aFullLibrarySaysSo() {
    val library = open()
    repeat(Library.MOST) { library.save(Patch.shipped[it % Patch.shipped.size], "Patch $it") }
    assertEquals("There is room for 200 patches. Delete one first.", assertFailsWith<Library.Full> { library.save(one, "One more") }.message)
    library.save(one, "Patch 7")
    assertEquals(Library.MOST, library.patches.size)
  }

  @Test fun aFolderThatCannotBeWrittenSaysSo() {
    val library = Library(File(folder, "file").apply { writeText("not a folder") })
    val why = assertFailsWith<Library.Disk> { library.save(one, "One") }.message!!
    assertTrue(why.startsWith("It could not be saved: "), why)
    assertTrue(library.patches.isEmpty(), "what was not saved is not shown")
  }

  @Test fun aLaterChangeStaysLater() {
    val library = open()
    val saved = library.save(one, "One").saved
    clock = 10.0 // the phone's clock was set back
    library.save(two, "Two")
    library.save(patch("", 60), "One")
    val again = open()
    assertEquals(JsonPrimitive(60), again.patches.first { it.id == saved.id }.fields["bpm"])
    assertEquals("One", again.names[0], "a change is later than the one before it, whatever the clock says")
  }

  @Test fun keepsStars() {
    val library = open()
    library.setStar(true, "patch:First Light")
    library.setStar(true, "patch:Wind Harp")
    library.setStar(false, "patch:First Light")
    assertEquals(setOf("patch:Wind Harp"), library.stars)
    assertEquals(setOf("patch:Wind Harp"), open().stars)
  }

  @Test fun strangeThingsDoNoHarm() {
    open().save(one, "One")
    val (future, other) = List(2) { UUID.randomUUID().toString().uppercase() }
    val kept = File(folder, "$future.json").apply { writeText("""{"app":"chromesthesia","id":"$future","changed":9e9,"version":2,"name":"From the future","data":{}}""") }
    File(folder, "$other.json").writeText("{")
    File(folder, "${UUID.randomUUID().toString().uppercase()}.json").writeText("""{"id":"../../evil","changed":9e9,"version":1,"name":"x","data":{"bpm":90}}""")
    File(folder, "notes.txt").writeText("not ours")
    File(folder, "stars.json").writeText("[1, 2")
    File(folder, "deep.json").writeText("[".repeat(100_000))
    val library = open()
    assertEquals(listOf("One"), library.names)
    assertTrue(library.stars.isEmpty())
    library.save(two, "Two")
    assertTrue(kept.exists(), "a newer version's patch is kept for it")
    assertTrue(folder.listFiles()!!.none { it.name.endsWith(".new") }, "no half written file is left")
  }

  @Test fun readsWhatAnIPhoneWrote() {
    val id = "6F9619FF-8B86-D011-B42D-00C04FC964FF"
    File(folder, "$id.json").writeText("""{"data":{"bpm":90},"version":1,"name":"From an iPhone","changed":1766800000.25,"app":"chromesthesia","id":"$id"}""")
    File(folder, "stars.json").writeText("""{"patch:First Light":{"on":true,"changed":1766800000.5},"patch:Wind Harp":{"on":false,"changed":1766800001}}""")
    val library = open()
    assertEquals(id, library.patches.single().id)
    assertEquals(setOf("patch:First Light"), library.stars)
  }

  @Test fun marksOfDeletedPatchesDoNotPileUp() {
    val library = open()
    repeat(Library.MOST_MARKS + 30) { library.delete(library.save(one, "Gone").saved) }
    open()
    assertEquals(Library.MOST_MARKS, folder.listFiles()!!.size)
  }

  /** The numbers that two engines don't have in common. */
  private fun apart(a: Engine, b: Engine): List<String> = Parameter.all.filter { p ->
    val sliders = p.effect?.let { a[it].toInt() }
    // An effect has its own number of sliders, and what lies behind the last one is nobody's.
    (0 until p.count).any { (sliders == null || p.slider(it, sliders) != null) && abs(a[p, it] - b[p, it]) > abs(a[p, it]) * 1e-12 }
  }.map { it.key }

  @Test fun opensOnTheSoundItWasLeftOn() {
    for ((nth, patch) in Patch.shipped.withIndex()) Engine(48_000.0).use { engine -> Engine(48_000.0).use { next ->
      engine.load(patch)
      engine[Parameter.named("volume")] = 0.31
      if (nth % 2 == 0) engine[Parameter.named("bpm")] = 71.0
      val sound = Patch(id = patch.id, name = patch.name, trim = patch.trim, fields = engine.sound(patch).fields + ("formulaX" to JsonPrimitive("w * 0.25")))
      val last = assertNotNull(LastSound.read(LastSound(patch, sound, engine.device).data()))
      next.device = last.device
      next.load(last.sound)
      assertEquals(emptyList(), apart(engine, next), "${patch.name} lost something")
      assertEquals(JsonPrimitive("w * 0.25"), last.sound.fields["formulaX"])
      assertEquals(listOf(patch.id, patch.name, patch.about), last.patch.run { listOf(id, name, about) })
      assertEquals(nth % 2 == 0, next.isMoved(last.patch), "${patch.name}: is it changed?")
      next.load(last.patch)
      assertEquals(patch.fields.keys, last.patch.fields.keys, "${patch.name} is another patch")
    } }
  }

  @Test fun aLastSoundIsReadWithCare() {
    val mine = Patch(id = "a-1", name = "Mine", fields = Patch.shipped[3].fields)
    val kept = LastSound(mine, mine, emptyMap()).data()
    val back = assertNotNull(LastSound.read(kept))
    assertEquals(listOf("a-1", "Mine"), listOf(back.patch.id, back.patch.name))
    assertTrue(back.device.isEmpty())
    for (bad in listOf(ByteArray(0), kept.copyOf(kept.size - 9), """{"id":"x","sound":{}}""".toByteArray(), "[".repeat(100_000).toByteArray())) assertNull(LastSound.read(bad))
    val odd = """{"id":"x","sound":{"app":"chromesthesia","version":1,"name":"x","data":{"bpm":90,"scaleName":7}},"device":{"volume":"loud"}}"""
    val some = assertNotNull(LastSound.read(odd.toByteArray()))
    assertEquals(setOf("bpm"), some.sound.fields.keys, "what makes sense is kept")
    assertEquals(JsonPrimitive(90), some.patch.fields["bpm"])
    assertFalse("volume" in some.device)
  }
}
