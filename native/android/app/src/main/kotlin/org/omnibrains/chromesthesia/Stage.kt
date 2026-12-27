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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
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
import org.omnibrains.chromesthesia.kit.Parameter

/** The picture, with the scan points on it. Drag to move the scan, pinch to size it, and tap twice to put it back. */
@Composable
fun Stage(modifier: Modifier = Modifier) = BoxWithConstraints(modifier.fillMaxSize()) {
  val synth = LocalSynth.current
  val assets = LocalContext.current.assets
  val shape = maxWidth / maxHeight
  val isTall = shape < 1
  val scene = synth.scene
  val picture = remember(scene, isTall) { Picture.of(assets, scene, isTall) }
  LaunchedEffect(picture, shape) { picture?.giveTo(synth.engine, shape) }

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
  if (picture != null) Image(remember(picture) { picture.image.asImageBitmap() }, contentDescription = null, whole, contentScale = ContentScale.Crop)
  else if (scene is Picture.Film) MovieStage(scene, whole)
  Box(whole.then(touch).testTag("stage").semantics {
    contentDescription = "Picture: ${scene.name}. " + if (synth.mode == "score") "Read as a score, from side to side" else "Drag to move the scan, pinch to size it"
  })
  val shade by animateFloatAsState(if (synth.isPlaying) 0f else 0.25f, label = "shade")
  Canvas(Modifier.fillMaxSize()) { drawRect(Color.Black, alpha = shade) }
  Points()
}

/** Drawn at the screen's own rate while it plays, and nothing else is drawn again with it. */
@Composable
private fun Points() {
  val synth = LocalSynth.current
  var frame by remember { mutableLongStateOf(0) }
  LaunchedEffect(synth.isPlaying) { while (synth.isPlaying) withFrameNanos { frame = it } }
  val points = remember { FloatArray(Parameter.POINTS * 4) }
  Canvas(Modifier.fillMaxSize()) {
    frame // read here, so that only this is drawn anew
    if (!synth.isPlaying) return@Canvas
    synth.engine.read(points)
    // Plain dots until the kit has the shapes of the Apple app's points (2.51e).
    for (at in points.indices step 4) {
      if (points[at + 3] == 0f) continue
      val sounds = points[at + 2] > 0
      drawCircle(Color.White, (if (sounds) 9 else 5).dp.toPx(), Offset(points[at] * size.width, points[at + 1] * size.height), alpha = if (sounds) 1f else 0.5f)
    }
  }
}
