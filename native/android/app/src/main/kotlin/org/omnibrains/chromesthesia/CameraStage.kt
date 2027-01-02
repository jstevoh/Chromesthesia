package org.omnibrains.chromesthesia

import androidx.camera.core.AspectRatio
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.camera.view.PreviewView
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.awaitCancellation
import org.omnibrains.chromesthesia.kit.PictureFilter

/** What the camera sees fills the screen and is what the points play. It goes to the screen and to the engine, and nowhere else. */
@Composable
fun CameraStage(scene: Picture.Camera, shape: Float, filter: PictureFilter, modifier: Modifier) {
  val synth = LocalSynth.current
  val context = LocalContext.current
  val owner = LocalLifecycleOwner.current
  val shapeNow by rememberUpdatedState(shape)
  // A TextureView inside: the other kind lies on a layer of its own, which no filter reaches.
  val view = remember { PreviewView(context).apply { implementationMode = PreviewView.ImplementationMode.COMPATIBLE; scaleType = PreviewView.ScaleType.FILL_CENTER } }
  // Round the view, so that the filter is only seen: the points read frames of their own.
  AndroidView({ view }, modifier.graphicsLayer { colorFilter = filter.colorFilter })
  LaunchedEffect(scene, owner) {
    // The same shape for both, so that the middle of one shows what the middle of the other does.
    fun like(size: ResolutionStrategy) = ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy(AspectRatio.RATIO_16_9, AspectRatioStrategy.FALLBACK_RULE_AUTO)).setResolutionStrategy(size).build()
    val shown = Preview.Builder().setResolutionSelector(like(ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY)).build().apply { surfaceProvider = view.surfaceProvider }
    val read = ImageAnalysis.Builder()
      .setResolutionSelector(like(ResolutionStrategy(android.util.Size(640, 360), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)))
      .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
      .setOutputImageRotationEnabled(true) // upright, however the phone is held
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .build()
    val frames = Frames(synth)
    read.setAnalyzer(ContextCompat.getMainExecutor(context)) { image ->
      image.use { val frame = it.toBitmap(); frames.give(frame, Frames.middle(frame.width, frame.height, shapeNow), isMirrored = scene.facesPerson) }
      // A film gets what the screen shows, which is larger.
      if (synth.recorder.wantsFrames != null) view.bitmap?.let(synth.recorder::give)
    }
    var cameras: ProcessCameraProvider? = null
    try {
      cameras = ProcessCameraProvider.awaitInstance(context)
      val wanted = if (scene.facesPerson) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
      val other = if (scene.facesPerson) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
      cameras.bindToLifecycle(owner, if (cameras.hasCamera(wanted)) wanted else other, shown, read)
      awaitCancellation()
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) { // CameraX says what went wrong in many ways: none there, in use, broken
      synth.trouble = "The camera could not be opened."
    } finally {
      read.clearAnalyzer()
      cameras?.unbind(shown, read)
    }
  }
}
