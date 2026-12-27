package org.omnibrains.chromesthesia

import android.content.Context
import android.graphics.Bitmap
import android.graphics.SurfaceTexture
import android.media.MediaExtractor
import android.media.MediaFormat
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import android.view.Surface
import org.omnibrains.chromesthesia.kit.Engine
import org.omnibrains.chromesthesia.kit.FilmFrames
import org.omnibrains.chromesthesia.kit.FilmInput
import org.omnibrains.chromesthesia.kit.FrameSource
import org.omnibrains.chromesthesia.kit.MovieLoop
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * A video as a film's scene: its frames and its own sound, read from the file as fast as the phone can, round and round in its
 * loop. Nothing is played. `wide` and `high` are what the film needs of it.
 */
internal class MovieScene(context: Context, scene: Picture.Film, loop: MovieLoop, wide: Int, high: Int, private val engine: Engine, isHeard: Boolean) : AutoCloseable {
  private val open = { file: MediaExtractor -> scene.open(context, file, isTall = wide < high) }
  private val shape = wide.toFloat() / high
  private val sound = if (isHeard) SoundTrack(open) else null
  private val input = sound?.let { FilmInput(engine, loop, it) }
  /** OpenGL belongs to the thread that made it, and the one that makes the film has the encoder's. */
  private val desk = Executors.newSingleThreadExecutor { Thread(it, "a film's frames") }
  private val glass = try { desk.submit<FrameGlass> { FrameGlass(open, wide, high) }.got() } catch (e: Exception) { desk.shutdown(); input?.close(); sound?.close(); throw e }
  private val frames = FilmFrames(loop, glass)
  private val small = SmallFrame()
  /** What the points see. */
  lateinit var seen: ByteBuffer
    private set
  val frame: Bitmap get() = glass.bitmap

  /** Before the engine makes the next `seconds` of the film. True when the frame is another one. */
  fun give(now: Double, seconds: Double): Boolean {
    input?.give(now, seconds)
    val isNew = desk.submit<Boolean> { frames.show(now) }.got()
    if (isNew) {
      seen = small.of(frame, Frames.middle(frame.width, frame.height, shape))
      engine.setFrame(seen, Picture.WIDTH, Picture.HEIGHT, now)
    }
    if (!::seen.isInitialized) throw IOException("That video has no picture there.")
    return isNew
  }
  private fun <T> Future<T>.got(): T = try { get() } catch (e: ExecutionException) { throw e.cause ?: e }

  override fun close() {
    desk.submit { glass.close() }
    desk.shutdown()
    input?.close()
    sound?.close()
  }
}

/** A video's frames as bitmaps. OpenGL makes the decoder's colors into red, green and blue, turns the frame the way it was filmed and brings it to size. For the thread that made it. */
private class FrameGlass(open: (MediaExtractor) -> Unit, wide: Int, high: Int) : FrameSource<Int>, AutoCloseable {
  private val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
  private var context = EGL14.EGL_NO_CONTEXT
  private var page = EGL14.EGL_NO_SURFACE
  private lateinit var texture: SurfaceTexture
  private var surface: Surface? = null
  private var decoding: Decoding? = null
  private val bell = HandlerThread("a film's frames come").apply { start() }
  private val come = Semaphore(0)
  private val turn = FloatArray(16)
  private var turning = 0
  lateinit var bitmap: Bitmap
    private set
  private lateinit var pixels: ByteBuffer
  private val corners = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer().apply { put(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)); flip() }

  init {
    try {
      decoding = Decoding(open, "video/") { codec, format ->
        val isOnItsSide = format.getInteger(MediaFormat.KEY_ROTATION, 0) % 180 != 0
        val (w, h) = (format.getInteger(MediaFormat.KEY_WIDTH) to format.getInteger(MediaFormat.KEY_HEIGHT)).let { (w, h) -> if (isOnItsSide) h to w else w to h }
        // As large as the film needs, and no larger than the video is.
        val by = minOf(1f, maxOf(wide.toFloat() / w, high.toFloat() / h))
        bitmap = Bitmap.createBitmap((w * by).roundToInt().coerceAtLeast(1), (h * by).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        pixels = ByteBuffer.allocateDirect(bitmap.byteCount).order(ByteOrder.nativeOrder())
        paper()
        codec.configure(format, surface, null, 0)
      }
    } catch (e: Exception) { close(); throw e }
  }

  /** Something to draw on that nobody sees, and the texture that the decoder fills. */
  private fun paper() {
    ask(EGL14.eglInitialize(display, IntArray(1), 0, IntArray(1), 0))
    val configs = arrayOfNulls<EGLConfig>(1)
    val found = IntArray(1)
    ask(EGL14.eglChooseConfig(display, intArrayOf(
      EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8, EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT, EGL14.EGL_NONE,
    ), 0, configs, 0, 1, found, 0) && found[0] > 0)
    context = EGL14.eglCreateContext(display, configs[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
    page = EGL14.eglCreatePbufferSurface(display, configs[0], intArrayOf(EGL14.EGL_WIDTH, bitmap.width, EGL14.EGL_HEIGHT, bitmap.height, EGL14.EGL_NONE), 0)
    ask(EGL14.eglMakeCurrent(display, page, page, context))

    val program = GLES20.glCreateProgram()
    for ((kind, code) in listOf(
      // Upside down: what is read back begins at the bottom, and a bitmap at the top.
      GLES20.GL_VERTEX_SHADER to "attribute vec2 corner; uniform mat4 turn; varying vec2 at; void main() { gl_Position = vec4(corner, 0.0, 1.0); at = (turn * vec4(corner.x * 0.5 + 0.5, 0.5 - corner.y * 0.5, 0.0, 1.0)).xy; }",
      GLES20.GL_FRAGMENT_SHADER to "#extension GL_OES_EGL_image_external : require\nprecision mediump float; varying highp vec2 at; uniform samplerExternalOES picture; void main() { gl_FragColor = vec4(texture2D(picture, at).rgb, 1.0); }",
    )) GLES20.glAttachShader(program, GLES20.glCreateShader(kind).also { GLES20.glShaderSource(it, code); GLES20.glCompileShader(it) })
    GLES20.glLinkProgram(program)
    ask(IntArray(1).also { GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, it, 0) }[0] != 0)
    GLES20.glUseProgram(program)
    turning = GLES20.glGetUniformLocation(program, "turn")
    val name = IntArray(1).also { GLES20.glGenTextures(1, it, 0) }[0]
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, name)
    for (which in listOf(GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_TEXTURE_MAG_FILTER)) GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, which, GLES20.GL_LINEAR)
    val corner = GLES20.glGetAttribLocation(program, "corner")
    GLES20.glEnableVertexAttribArray(corner)
    GLES20.glVertexAttribPointer(corner, 2, GLES20.GL_FLOAT, false, 0, corners)
    GLES20.glViewport(0, 0, bitmap.width, bitmap.height)
    texture = SurfaceTexture(name)
    texture.setOnFrameAvailableListener({ come.release() }, Handler(bell.looper))
    surface = Surface(texture)
  }
  private fun ask(went: Boolean) { if (!went) throw IOException("The phone’s graphics can’t read a video: ${EGL14.eglGetError()}") }

  override fun seek(place: Double) = decoding!!.seek(place)
  override fun next(): Pair<Int, Double>? {
    val decoding = decoding!!
    while (!decoding.isAtEnd) {
      val output = decoding.step(wait = 10_000) ?: continue
      // The last may come as an empty one that only says so.
      if (decoding.info.size > 0 || !decoding.isAtEnd) return output to decoding.info.presentationTimeUs / 1e6
      decoding.release(output)
    }
    return null
  }
  override fun drop(frame: Int) = decoding!!.release(frame)
  override fun show(frame: Int) {
    come.drainPermits()
    decoding!!.release(frame, shows = true)
    if (!come.tryAcquire(5, TimeUnit.SECONDS)) throw IOException("A frame of the video could not be drawn.")
    texture.updateTexImage()
    texture.getTransformMatrix(turn)
    GLES20.glUniformMatrix4fv(turning, 1, false, turn, 0)
    GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    pixels.rewind()
    GLES20.glReadPixels(0, 0, bitmap.width, bitmap.height, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixels)
    pixels.rewind()
    bitmap.copyPixelsFromBuffer(pixels)
  }

  override fun close() {
    decoding?.close()
    surface?.release()
    if (::texture.isInitialized) texture.release()
    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
    if (page != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, page)
    if (context != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, context)
    EGL14.eglReleaseThread()
    bell.quitSafely()
  }
}
