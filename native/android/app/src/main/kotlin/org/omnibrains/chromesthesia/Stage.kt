package org.omnibrains.chromesthesia

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** The picture, with the scan points on it. Drag to move the scan, pinch to size it, and tap twice to put it back. */
@Composable
fun Stage(modifier: Modifier = Modifier) = BoxWithConstraints(modifier.fillMaxSize()) {
  val synth = LocalSynth.current
  val assets = LocalContext.current.assets
  val shape = maxWidth / maxHeight
  val isTall = shape < 1
  val scene = synth.scene
  val picture = remember(scene, isTall) { Picture.of(assets, scene, isTall) }
  SideEffect { synth.shape = shape }
  LaunchedEffect(picture, shape) { picture?.let { synth.seen = it.giveTo(synth.engine, shape) } }

  // A score is always read whole, from side to side: there is no scan to move.
  val touch = if (synth.mode == "score") Modifier else Modifier
    .pointerInput(synth) {
      detectTransformGestures { _, pan, zoom, _ ->
        if (pan != Offset.Zero) {
          synth["scanCenterX"] = synth["scanCenterX"] + pan.x / size.width
          synth["scanCenterY"] = synth["scanCenterY"] + pan.y / size.height
        }
        if (zoom != 1f) synth["scanScale"] = (synth["scanScale"] * zoom).coerceIn(0.1, 3.0)
      }
    }
    .pointerInput(synth) {
      detectTapGestures(onDoubleTap = { synth["scanCenterX"] = 0.5; synth["scanCenterY"] = 0.5; synth["scanScale"] = 1.0 })
    }
  val whole = Modifier.fillMaxSize()
  // Only what is seen: the points read the picture as it is. Android has the blur from version 12 on; before, it leaves it out.
  val filter = synth.look.filter
  val shown = whole.blur(filter.blur.dp)
  if (picture != null) Image(remember(picture) { picture.image.asImageBitmap() }, contentDescription = null, shown, contentScale = ContentScale.Crop, colorFilter = filter.colorFilter)
  else if (scene is Picture.Film) MovieStage(scene, filter, shown)
  else if (scene is Picture.Camera) CameraStage(scene, shape, filter, shown)
  Box(whole.then(touch).testTag("stage").semantics {
    contentDescription = "Picture: ${scene.name}. " + if (synth.mode == "score") "Read as a score, from side to side" else "Drag to move the scan, pinch to size it"
  })
  val shade by animateFloatAsState(if (synth.isPlaying) 0f else 0.25f, label = "shade")
  Canvas(Modifier.fillMaxSize()) { drawRect(Color.Black, alpha = shade) }
  PointsView()
}
