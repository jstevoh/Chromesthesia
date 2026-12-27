package org.omnibrains.chromesthesia

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SecondaryScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

/** The pages of the controls. A new panel is a line here, and a file of its own. */
private val pages: List<Pair<String, @Composable () -> Unit>> = listOf(
  "Sound" to { SoundPage() }, "Scan" to { ScanPage() }, "Effects" to { EffectsPage() }, "Drone" to { DronePage() }, "Steps" to { StepsPage() }, "Look" to { LookPage() }, "MIDI" to { MidiPage() },
)

/** The picture fills the screen. On a phone the controls rise over its lower half; with more room they stay open beside it. */
@Composable
internal fun MainScreen(synth: Synth) = Dressed {
  CompositionLocalProvider(LocalSynth provides synth) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Ink.panel)) {
      val isWide = maxWidth >= 840.dp
      val isLow = maxHeight < 560.dp
      var showsControls by rememberSaveable(isWide) { mutableStateOf(isWide) }
      var page by rememberSaveable { mutableIntStateOf(0) }
      // Until the person opens or closes it, the screen's height decides.
      var showsPatches by rememberSaveable { mutableStateOf(false) }
      var showsRecord by rememberSaveable { mutableStateOf(false) }
      var showsAbout by rememberSaveable { mutableStateOf(false) }
      // Android's own chooser shows the photos and hands over the one that was touched, so the app needs no permission to see them all.
      val photos = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(synth::open) }
      val choosePhoto = { photos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)) }
      var legend by rememberSaveable { mutableStateOf<Boolean?>(null) }
      Row {
        Box(Modifier.weight(1f).fillMaxHeight()) {
          Stage()
          if (synth.visit.stage == FirstVisit.Stage.START && !synth.isPlaying && synth.scene == Picture.demos[0]) TapToPlay()
          Column(Modifier.align(Alignment.TopStart).safeDrawingPadding().padding(12.dp), Arrangement.spacedBy(8.dp)) {
            Trouble()
            if (synth.isPlaying && synth.playsPoints) LegendView(legend ?: !isLow, Modifier.keptClear("legend")) { legend = it }
          }
          Column(Modifier.align(Alignment.BottomCenter).safeDrawingPadding().padding(horizontal = 12.dp, vertical = 8.dp).keptClear("bar"), Arrangement.spacedBy(10.dp), Alignment.CenterHorizontally) {
            if (synth.visit.stage == FirstVisit.Stage.HINTS) FirstHints(Modifier, choosePhoto, { showsPatches = true }, { synth.surprise(withSound = true) }, synth.visit::end)
            MovieBar()
            SoundBar { showsPatches = true }
            Transport(Modifier, choosePhoto, showAbout = { showsAbout = true }, showRecord = { showsRecord = true }) { showsControls = !showsControls }
          }
        }
        if (isWide && showsControls) Column(Modifier.width(390.dp).fillMaxHeight().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.End))) { Pages(page) { page = it } }
      }
      if (!isWide) Sheet(showsControls, Modifier.align(Alignment.BottomCenter), close = { showsControls = false }) { Pages(page) { page = it } }
      if (showsAbout) About { showsAbout = false }
      if (showsPatches) PatchPage { showsPatches = false }
      if (showsRecord) RecordPage { showsRecord = false }
      // A phone that falls asleep would end a film.
      val view = LocalView.current
      val isBusy = synth.recorder.isBusy
      DisposableEffect(isBusy) { view.keepScreenOn = isBusy; onDispose { view.keepScreenOn = false } }
    }
  }
}

/** The controls, a page at a time. */
@Composable
private fun Pages(page: Int, turn: (Int) -> Unit) {
  if (pages.size > 1) {
    SecondaryScrollableTabRow(page, containerColor = Ink.panel, contentColor = Color.White, edgePadding = 16.dp) {
      pages.forEachIndexed { at, (name) -> Tab(at == page, onClick = { turn(at) }, Modifier.testTag("page-$name"), text = { Text(name) }) }
    }
  }
  key(page) { // each page opens at its top
    Column(Modifier.testTag("page").fillMaxWidth().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(bottom = 16.dp)) { pages[page].second() }
  }
}

/**
 * Half a phone's screen, with the picture still there to touch, which Android's own sheets don't allow with this height.
 * Its head pulls it up over the picture, or down and away. The bar with Stop is behind it, so it has its own.
 */
@Composable
private fun Sheet(isOpen: Boolean, modifier: Modifier, close: () -> Unit, content: @Composable () -> Unit) = AnimatedVisibility(isOpen, modifier, slideInVertically { it }, slideOutVertically { it }) {
  BackHandler(onBack = close)
  BoxWithConstraints(Modifier.fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
    val whole = with(LocalDensity.current) { maxHeight.toPx() }
    var high by remember { mutableFloatStateOf(HALF) }
    val shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
    Column(Modifier.testTag("sheet").widthIn(max = 640.dp).fillMaxWidth().fillMaxHeight(high).clip(shape).background(Ink.panel).border(1.dp, Ink.line, shape)) {
      Row(
        Modifier.fillMaxWidth().draggable(
          rememberDraggableState { high = (high - it / whole).coerceIn(0.1f, FULL) }, Orientation.Vertical,
          onDragStopped = { speed ->
            val aims = high - speed / whole * 0.2f // where it would come to rest
            if (aims < HALF / 2) close() else high = if (aims > (HALF + FULL) / 2) FULL else HALF
          },
        ).padding(start = 20.dp, end = 12.dp, top = 12.dp, bottom = 8.dp),
        Arrangement.spacedBy(4.dp), Alignment.CenterVertically,
      ) {
        Text("Controls", Modifier.weight(1f), color = Color.White, style = MaterialTheme.typography.titleMedium)
        PlayButton(Modifier.testTag("sheet-play"), size = 48)
        SignButton(Signs.close, "Close the controls", Modifier.testTag("sheet-close"), tint = Ink.quiet, press = close)
      }
      content()
    }
  }
}
private const val HALF = 0.5f
private const val FULL = 0.92f

/** Play, the picture, the recorder and the controls. The sound has a bar of its own above it. */
@Composable
private fun Transport(modifier: Modifier, choosePhoto: () -> Unit, showAbout: () -> Unit, showRecord: () -> Unit, showControls: () -> Unit) = Row(
  modifier.widthIn(max = 560.dp).fillMaxWidth().background(Ink.bar, CircleShape).border(1.dp, Ink.line, CircleShape).padding(8.dp),
  Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
) {
  PlayButton(Modifier.testTag("play"))
  PictureMenu(Modifier.weight(1f), choosePhoto, showAbout)
  RecordButton(showRecord)
  SignButton(Signs.controls, "Controls", Modifier.testTag("sound"), press = showControls)
}

@Composable
internal fun PlayButton(modifier: Modifier, size: Int = 52) {
  val synth = LocalSynth.current
  val says = if (synth.isPlaying) "Stop" else "Play"
  Box(
    modifier.size(size.dp).clip(CircleShape).background(if (synth.isPlaying) Color.White.copy(alpha = 0.2f) else Ink.play)
      .clickable(role = Role.Button, onClick = synth::togglePlay).semantics { contentDescription = says },
    contentAlignment = Alignment.Center,
  ) { Icon(if (synth.isPlaying) Signs.stop else Signs.play, contentDescription = null, tint = Color.White) }
}

/** Which picture is played. */
@Composable
private fun PictureMenu(modifier: Modifier, choosePhoto: () -> Unit, showAbout: () -> Unit) {
  val synth = LocalSynth.current
  var isOpen by remember { mutableStateOf(false) }
  val context = LocalContext.current
  val cameras = remember { listOf(PackageManager.FEATURE_CAMERA, PackageManager.FEATURE_CAMERA_FRONT).map(context.packageManager::hasSystemFeature) }
  // Asks the first time, and answers at once when the person has said yes before.
  val leave = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { may ->
    if (may) synth.show(Picture.Camera(facesPerson = !cameras[0])) else synth.trouble = "The camera is turned off for Chromesthesia. Turn it on in the phone’s settings, under Apps, Chromesthesia, Permissions."
  }
  Box(modifier) {
    Row(
      Modifier.testTag("picture").clip(CircleShape).clickable(role = Role.DropdownList) { isOpen = true }.semantics(mergeDescendants = true) { contentDescription = "Picture: ${synth.scene.name}" }.heightIn(min = 48.dp).padding(horizontal = 12.dp),
      Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
    ) {
      Icon(Signs.picture, contentDescription = null, tint = Color.White)
      Text(if (synth.isOpening) "Opening…" else synth.scene.name, Modifier.weight(1f, fill = false), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
      Icon(Signs.choose, contentDescription = null, Modifier.size(18.dp), tint = Ink.lilac)
    }
    DropdownMenu(isOpen, onDismissRequest = { isOpen = false }, containerColor = Ink.row) {
      DropdownMenuItem({ Text("Choose a photo or video") }, onClick = { isOpen = false; choosePhoto() })
      val camera = synth.scene as? Picture.Camera
      if (camera != null && cameras.all { it }) DropdownMenuItem({ Text("Turn the camera around") }, onClick = { isOpen = false; synth.show(Picture.Camera(!camera.facesPerson)) })
      if (camera == null && cameras.any { it }) DropdownMenuItem({ Text("Use the camera") }, onClick = { isOpen = false; leave.launch(Manifest.permission.CAMERA) })
      DropdownMenuItem({ Text("Make a new picture") }, onClick = { isOpen = false; synth.surprise(withSound = false) })
      DropdownMenuItem({ Text("New picture and sound") }, onClick = { isOpen = false; synth.surprise(withSound = true) })
      for ((title, scenes) in listOf("Videos to try" to Picture.films, "Pictures to try" to Picture.demos)) {
        Text(title, Modifier.padding(horizontal = 12.dp, vertical = 8.dp), color = Ink.quiet, style = MaterialTheme.typography.titleSmall)
        for (one in scenes) DropdownMenuItem(
          { Text(one.name) }, onClick = { isOpen = false; synth.show(one) },
          trailingIcon = { if (one == synth.scene) Icon(Signs.chosen, contentDescription = "Chosen", tint = Ink.lilac) },
        )
      }
      DropdownMenuItem({ Text("About Chromesthesia") }, onClick = { isOpen = false; showAbout() })
    }
  }
}

@Composable
private fun Trouble() {
  val synth = LocalSynth.current
  val trouble = synth.trouble ?: return
  Row(Modifier.testTag("trouble").background(Ink.bar, RoundedCornerShape(12.dp)).padding(start = 16.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(trouble, Modifier.weight(1f, fill = false), color = Color.White)
    SignButton(Signs.close, "Close", tint = Ink.quiet) { synth.trouble = null }
  }
}
