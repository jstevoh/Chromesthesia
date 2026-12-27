package org.omnibrains.chromesthesia

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.omnibrains.chromesthesia.kit.Parameter

class MainActivity : ComponentActivity() {
  val synth: Synth by viewModels()

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    setContent { MaterialTheme(colorScheme = darkColorScheme()) { MainScreen(synth) } }
  }
}

/** The frame's own: the picture, the points on it, and Play. The real one is part f of plan/2.51.md. */
@Composable
internal fun MainScreen(synth: Synth) = BoxWithConstraints(Modifier.fillMaxSize()) {
  val assets = LocalContext.current.assets
  val shape = maxWidth / maxHeight
  val picture = remember(shape < 1) { Picture.ours(assets, "aurora", tall = shape < 1) }
  LaunchedEffect(picture, shape) { picture.giveTo(synth.engine, shape) }
  Image(remember(picture) { picture.image.asImageBitmap() }, contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)

  var frame by remember { mutableLongStateOf(0) }
  LaunchedEffect(synth.isPlaying) { while (synth.isPlaying) withFrameNanos { frame = it } }
  val points = remember { FloatArray(Parameter.POINTS * 4) }
  Canvas(Modifier.fillMaxSize()) {
    frame // read here, so that only this is drawn anew
    synth.engine.read(points)
    for (at in points.indices step 4) {
      if (points[at + 3] == 0f) continue
      val sounds = points[at + 2] > 0
      drawCircle(Color.White, (if (sounds) 9 else 5).dp.toPx(), Offset(points[at] * size.width, points[at + 1] * size.height), alpha = if (sounds) 1f else 0.5f)
    }
  }
  Button(synth::togglePlay, Modifier.align(Alignment.BottomCenter).safeDrawingPadding().padding(24.dp)) { Text(if (synth.isPlaying) "Stop" else "Play") }
  synth.trouble?.let { Text("No sound: $it", Modifier.align(Alignment.TopCenter).safeDrawingPadding().padding(24.dp), color = Color.White) }
}
