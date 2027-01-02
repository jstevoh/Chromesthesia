package org.omnibrains.chromesthesia

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.omnibrains.chromesthesia.kit.PathMaker
import org.omnibrains.chromesthesia.kit.PathShelf
import org.omnibrains.chromesthesia.kit.ScanPath
import java.io.File
import java.io.IOException

/** The person's own scan paths, and the maker as they left it, on this phone. */
class PathBook(app: Context) {
  private val file = File(app.filesDir, "Paths.json")
  private val kept = app.getSharedPreferences("path-maker", Context.MODE_PRIVATE)

  var shelf by mutableStateOf(try { if (file.exists()) PathShelf.read(file.readBytes()) else PathShelf() } catch (_: IOException) { PathShelf() })
    private set
  var maker by mutableStateOf(kept.getString("maker", null)?.let { PathMaker.read(it.encodeToByteArray()) } ?: PathMaker())
    private set
  /** Whether the maker's sliders are open. */
  var isMaking by mutableStateOf(false)
  var trouble by mutableStateOf<String?>(null)
    private set

  fun make(next: PathMaker) {
    maker = next
    kept.edit().putString("maker", next.data().decodeToString()).apply()
  }
  fun save(formulas: List<String>, name: String) =
    shelf.save(formulas, name, maker)?.let(::keep) ?: run { trouble = "There is room for ${PathShelf.MOST} paths. Delete one first." }
  fun delete(path: ScanPath) = keep(shelf.delete(path))

  private fun keep(next: PathShelf) {
    trouble = try { file.replace(next.data()); shelf = next; null } catch (e: IOException) { "It could not be saved: ${e.message}" }
  }
}
