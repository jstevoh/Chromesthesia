package org.omnibrains.chromesthesia

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import org.omnibrains.chromesthesia.kit.OtherWork

/** What the app is and which version, the privacy policy and support, and the notices of other people's work in it. After AboutView.swift. */
@Composable
fun About(close: () -> Unit) {
  var showsNotices by rememberSaveable { mutableStateOf(false) }
  val back = { if (showsNotices) showsNotices = false else close() }
  Dialog(back, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
    Column(Modifier.fillMaxSize().background(Ink.panel).safeDrawingPadding()) {
      Row(Modifier.padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        SignButton(if (showsNotices) Signs.back else Signs.close, if (showsNotices) "Back" else "Close", Modifier.testTag("about-back"), press = back)
        Text(if (showsNotices) "Other People’s Work" else "About", Modifier.semantics { heading() }, color = Color.White, style = MaterialTheme.typography.titleLarge)
      }
      if (showsNotices) Notices() else Main { showsNotices = true }
    }
  }
}

@Composable
private fun Main(showNotices: () -> Unit) = Column(Modifier.verticalScroll(rememberScrollState())) {
  val context = LocalContext.current
  val pages = LocalUriHandler.current
  val version = remember { context.packageManager.getPackageInfo(context.packageName, 0).let { "Version ${it.versionName} (${it.longVersionCode})" } }
  Section {
    Column(Modifier.padding(16.dp)) {
      Text("Chromesthesia", color = Color.White, style = MaterialTheme.typography.headlineSmall)
      Text("Points of light move over a picture, and the color under each one is a sound.", Modifier.padding(vertical = 6.dp), color = Color.White)
      Text(version, Modifier.testTag("version"), color = Ink.quiet)
    }
  }
  Section(footer = "Your pictures and what the camera sees stay on this phone.") {
    for ((name, page) in listOf("Privacy Policy" to "privacy.html", "Support" to "support.html", "Chromesthesia on the Web" to "")) {
      // A phone may have no browser, and Android says so by an exception.
      Action(name, "page-$page") { runCatching { pages.openUri("https://chromesthesia.web.app/$page") } }
    }
  }
  Section(footer = "Parts of the sound engine follow open source code. Its licenses are here.") { Action("Other People’s Work", "notices", press = showNotices) }
}

@Composable
private fun Notices() {
  val context = LocalContext.current
  // A paragraph at a time, because all of it is long.
  val paragraphs = remember { (OtherWork.text + "\n\n" + context.resources.openRawResource(R.raw.android_notices).bufferedReader().use { it.readText() }).split(Regex("\n{2,}")) }
  LazyColumn(Modifier.testTag("notices-text").padding(horizontal = 20.dp)) {
    items(paragraphs) { Text(it, Modifier.padding(vertical = 6.dp), color = Color.White, style = MaterialTheme.typography.bodySmall) }
  }
}
