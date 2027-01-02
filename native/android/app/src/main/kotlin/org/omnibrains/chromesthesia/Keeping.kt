package org.omnibrains.chromesthesia

import android.app.Application
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.core.content.FileProvider
import org.omnibrains.chromesthesia.kit.LastSound
import org.omnibrains.chromesthesia.kit.Library
import org.omnibrains.chromesthesia.kit.Patch
import org.omnibrains.chromesthesia.kit.PatchFile
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

// What the app keeps, and how a sound goes out of it and comes in. After Keeping.swift, without iCloud.

/** This phone's own patches and stars. */
internal fun ownLibrary(app: Context) = Library(File(app.filesDir, "Patches"))

private fun lastSoundFile(app: Context) = File(app.filesDir, "Last Sound.json")
/** The sound the app was left on, if it was used before. */
internal fun ownLastSound(app: Context): LastSound? = try { lastSoundFile(app).takeIf(File::exists)?.readBytes()?.let(LastSound::read) } catch (_: IOException) { null }
/** If it can't be written, the app opens on the one before. */
internal fun LastSound.keep(app: Context) {
  try { lastSoundFile(app).replace(data()) } catch (_: IOException) {}
}
/** Puts this in the file's place in one step: what was there stays whole if it can't be written. */
internal fun File.replace(data: ByteArray) {
  val new = File("$path.new")
  try {
    new.writeBytes(data)
    Files.move(new.toPath(), toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
  } catch (e: IOException) { new.delete(); throw e }
}

/** The way to another app, for a patch: as a link, or as a file with or without its picture. */
internal object Sending {
  fun link(patch: Patch): Intent? = PatchFile.fromPatch(patch.name, patch.fields).link()?.let { link ->
    Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, patch.name).putExtra(Intent.EXTRA_TEXT, link), null)
  }

  /** Writes the file, so not on the main thread. Those sent before are gone from here by then. */
  fun file(app: Context, patch: Patch, picture: Bitmap? = null): Intent {
    val file = PatchFile.fromPatch(patch.name, patch.fields, picture?.let(::jpeg))
    val sent = File(app.cacheDir, "Sent")
    sent.listFiles().orEmpty().filter { System.currentTimeMillis() - it.lastModified() > 3_600_000 }.forEach(File::deleteRecursively)
    val at = File(File(sent, UUID.randomUUID().toString()).apply { mkdirs() }, file.fileName)
    at.writeBytes(file.data())
    val uri = FileProvider.getUriForFile(app, "${app.packageName}.recordings", at)
    return Intent.createChooser(
      Intent(Intent.ACTION_SEND).setType("application/json").putExtra(Intent.EXTRA_STREAM, uri).also { it.clipData = ClipData.newRawUri(at.name, uri) }.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null,
    )
  }

  /** Small enough to send: the web app's size. */
  private fun jpeg(picture: Bitmap): ByteArray {
    val by = 1280f / max(picture.width, picture.height)
    val small = if (by < 1) Bitmap.createScaledBitmap(picture, (picture.width * by).roundToInt().coerceAtLeast(1), (picture.height * by).roundToInt().coerceAtLeast(1), true) else picture
    return ByteArrayOutputStream().also { small.compress(Bitmap.CompressFormat.JPEG, 88, it) }.toByteArray()
  }
}

/** What another app hands over: a patch's file or its link. Null for an ordinary start. */
internal fun Intent.patchGiven(app: Application): (() -> PatchFile)? {
  @Suppress("DEPRECATION") val at: Uri? = if (action == Intent.ACTION_SEND) getParcelableExtra(Intent.EXTRA_STREAM) else data
  val words = getStringExtra(Intent.EXTRA_TEXT)
  return when {
    action != Intent.ACTION_SEND && action != Intent.ACTION_VIEW -> null
    at != null && at.scheme == "content" -> { { patchAt(app, at) } }
    at != null -> { { PatchFile.fromLink(at.toString()) } } // never file://, which could name a file of the app's own
    words != null -> { { PatchFile.fromLink(words) } }
    else -> null
  }
}

/** The patch in a file that the person chose. No more of it is read than a patch may have. */
internal fun patchAt(app: Context, at: Uri): PatchFile {
  val data = try { app.contentResolver.openInputStream(at)?.use { from -> from.readNBytesUpTo(PatchFile.MOST_BYTES + 1) } } catch (_: Exception) { null } // another app's fault can be of any kind
  return PatchFile.fromData(data ?: throw IOException("That file could not be read."))
}
/** InputStream.readNBytes came with Android 13. */
private fun java.io.InputStream.readNBytesUpTo(most: Int): ByteArray {
  val all = ByteArrayOutputStream()
  val some = ByteArray(65_536)
  while (all.size() < most) {
    val count = read(some, 0, minOf(some.size, most - all.size()))
    if (count < 0) break
    all.write(some, 0, count)
  }
  return all.toByteArray()
}
