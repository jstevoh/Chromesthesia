package org.omnibrains.chromesthesia

import android.graphics.Bitmap
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLExt
import android.opengl.GLES20
import android.opengl.GLUtils
import android.view.Surface
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * The way of a finished picture into the video encoder. By OpenGL, because only that lets a picture carry its own time:
 * one that is drawn on the encoder's surface by a Canvas gets the time at which it was drawn. It belongs to the thread that made it.
 */
internal class FilmGlass(private val surface: Surface, private val width: Int, private val height: Int) {
  private val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
  private var context = EGL14.EGL_NO_CONTEXT
  private var window = EGL14.EGL_NO_SURFACE
  private var isFirst = true
  /** The corners, as a strip of two triangles. Pictures have their first row at the top, and OpenGL at the bottom. */
  private val corners = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer().apply { put(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)); flip() }

  init {
    try { open() } catch (e: Exception) { close(); throw e }
  }

  private fun open() {
    ask(EGL14.eglInitialize(display, IntArray(1), 0, IntArray(1), 0))
    val configs = arrayOfNulls<EGLConfig>(1)
    val found = IntArray(1)
    ask(EGL14.eglChooseConfig(display, intArrayOf(
      EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGLExt.EGL_RECORDABLE_ANDROID, 1, EGL14.EGL_NONE,
    ), 0, configs, 0, 1, found, 0) && found[0] > 0)
    context = EGL14.eglCreateContext(display, configs[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
    window = EGL14.eglCreateWindowSurface(display, configs[0], surface, intArrayOf(EGL14.EGL_NONE), 0)
    ask(EGL14.eglMakeCurrent(display, window, window, context))

    val program = GLES20.glCreateProgram()
    for ((kind, code) in listOf(
      GLES20.GL_VERTEX_SHADER to "attribute vec2 corner; varying vec2 at; void main() { gl_Position = vec4(corner, 0.0, 1.0); at = vec2(corner.x * 0.5 + 0.5, 0.5 - corner.y * 0.5); }",
      GLES20.GL_FRAGMENT_SHADER to "precision mediump float; varying highp vec2 at; uniform sampler2D picture; void main() { gl_FragColor = vec4(texture2D(picture, at).rgb, 1.0); }",
    )) GLES20.glAttachShader(program, GLES20.glCreateShader(kind).also { GLES20.glShaderSource(it, code); GLES20.glCompileShader(it) })
    GLES20.glLinkProgram(program)
    val linked = IntArray(1).also { GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, it, 0) }
    ask(linked[0] != 0)
    GLES20.glUseProgram(program)
    val texture = IntArray(1).also { GLES20.glGenTextures(1, it, 0) }
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texture[0])
    for (which in listOf(GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_TEXTURE_MAG_FILTER)) GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, which, GLES20.GL_NEAREST) // a pixel for a pixel
    for (which in listOf(GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_TEXTURE_WRAP_T)) GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, which, GLES20.GL_CLAMP_TO_EDGE)
    val corner = GLES20.glGetAttribLocation(program, "corner")
    GLES20.glEnableVertexAttribArray(corner)
    GLES20.glVertexAttribPointer(corner, 2, GLES20.GL_FLOAT, false, 0, corners)
    GLES20.glViewport(0, 0, width, height)
  }
  private fun ask(went: Boolean) { if (!went) throw IOException("The phone’s graphics can’t draw a video: ${EGL14.eglGetError()}") }

  /** `picture` has the film's size. Waits while the encoder has no room for it. */
  fun show(picture: Bitmap, seconds: Double) {
    if (isFirst) GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, picture, 0) else GLUtils.texSubImage2D(GLES20.GL_TEXTURE_2D, 0, 0, 0, picture)
    isFirst = false
    GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    EGLExt.eglPresentationTimeANDROID(display, window, (seconds * 1e9).toLong())
    ask(EGL14.eglSwapBuffers(display, window))
  }

  fun close() {
    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
    if (window != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, window)
    if (context != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, context)
    EGL14.eglReleaseThread()
    // The display stays: the screen is drawn with it too.
    surface.release()
  }
}
