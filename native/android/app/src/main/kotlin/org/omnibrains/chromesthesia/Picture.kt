package org.omnibrains.chromesthesia

import android.content.ContentResolver
import android.content.Context
import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.graphics.Rect
import android.media.MediaExtractor
import android.media.MediaPlayer
import android.net.Uri
import org.omnibrains.chromesthesia.kit.Engine
import java.nio.ByteBuffer

/** A picture that fills the screen, and the part of it that shows, small, for the engine: a point plays the color seen under it. */
class Picture(val image: Bitmap) {
  /** `shape` is the width of what shows over its height. Returns the pixels it gave. */
  fun giveTo(engine: Engine, shape: Float): ByteBuffer {
    val small = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
    Canvas(small).drawBitmap(image, Frames.middle(image.width, image.height, shape), Rect(0, 0, WIDTH, HEIGHT), Paint(Paint.FILTER_BITMAP_FLAG))
    // ARGB_8888 is the name; red comes first in memory, as the engine wants it.
    val rgba = ByteBuffer.allocate(WIDTH * HEIGHT * 4)
    small.copyPixelsToBuffer(rgba)
    engine.setPicture(rgba.array(), WIDTH, HEIGHT)
    return rgba
  }

  /** What can be played, by its name. */
  sealed interface Scene { val name: String }
  data class Demo(val file: String, override val name: String) : Scene
  /** The person's own, or one that was made. */
  class Photo(override val name: String, val image: Bitmap) : Scene

  /** `facesPerson` is the one over the screen. */
  data class Camera(val facesPerson: Boolean) : Scene { override val name get() = "Camera" }

  /** A film. */
  sealed interface Film : Scene {
    /** Tells the player what to play. */
    fun open(context: Context, player: MediaPlayer, isTall: Boolean)
    /** The same for whoever reads its sound. */
    fun open(context: Context, file: MediaExtractor, isTall: Boolean)
  }
  data class DemoFilm(val file: String, override val name: String) : Film {
    override fun open(context: Context, player: MediaPlayer, isTall: Boolean) =
      context.assets.openFd("$file-${if (isTall) "tall" else "wide"}.mp4").use(player::setDataSource)
    override fun open(context: Context, file: MediaExtractor, isTall: Boolean) =
      context.assets.openFd("${this.file}-${if (isTall) "tall" else "wide"}.mp4").use(file::setDataSource)
  }
  data class Video(override val name: String, val at: Uri) : Film {
    override fun open(context: Context, player: MediaPlayer, isTall: Boolean) = player.setDataSource(context, at)
    override fun open(context: Context, file: MediaExtractor, isTall: Boolean) = file.setDataSource(context, at, null)
  }

  companion object {
    /** The size the web app scans at, whatever the picture's. */
    const val WIDTH = 320
    const val HEIGHT = 180

    /** Those the app brings, drawn by the web app's own code: `file` is there upright and wide. */
    val demos = listOf(Demo("lake", "Lake at Dusk"), Demo("rose-window", "Rose Window"), Demo("night-city", "Night City"), Demo("meadow", "Meadow"), Demo("aurora", "Aurora"))
    val films = listOf(DemoFilm("lanterns", "Lanterns"), DemoFilm("koi", "Koi Pond"), DemoFilm("lava", "Lava Lamp"))

    /** The picture of a scene that stands still, and null for one that moves. */
    fun of(assets: AssetManager, scene: Scene, tall: Boolean): Picture? = when (scene) {
      is Film, is Camera -> null
      is Demo -> assets.open("${scene.file}-${if (tall) "tall" else "wide"}.jpg").use { BitmapFactory.decodeStream(it) }
      is Photo -> scene.image
    }?.let(::Picture)

    /** One that came inside a patch, or null if it can't be read. */
    fun sent(name: String, data: ByteArray): Photo? = BitmapFactory.decodeByteArray(data, 0, data.size, BitmapFactory.Options().apply {
      inJustDecodeBounds = true
      BitmapFactory.decodeByteArray(data, 0, data.size, this)
      inJustDecodeBounds = false
      // A small file can hold a very large picture, which would take more memory than the app has.
      inSampleSize = generateSequence(1) { it * 2 }.first { maxOf(outWidth, outHeight) / it <= MOST }
    })?.let { Photo(name, it) }

    /** A photo of the phone's, turned the way it was taken and no larger than a 4K film needs. Takes a moment, so not on the main thread. */
    fun photo(resolver: ContentResolver, at: Uri): Photo {
      val image = ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, at)) { decoder, info, _ ->
        // The engine reads its pixels, which it can't in the graphics chip's own memory.
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
        val by = MOST.toFloat() / maxOf(info.size.width, info.size.height)
        if (by < 1) decoder.setTargetSize((info.size.width * by).toInt().coerceAtLeast(1), (info.size.height * by).toInt().coerceAtLeast(1))
      }
      return Photo("Your photo", image)
    }
    private const val MOST = 3840
  }
}
