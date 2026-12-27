package org.omnibrains.chromesthesia

import android.app.Application
import android.content.Intent
import android.media.AudioManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper
import java.util.concurrent.TimeUnit

/** Music's manners: what the app asks of Android and what makes it stop. That Android keeps its side is for a real phone. */
@RunWith(OnThisMachine::class)
@Config(sdk = [35])
class MannersTest {
  private val app = ApplicationProvider.getApplicationContext<Application>()
  private val audio = shadowOf(app.getSystemService(AudioManager::class.java))
  private val synth = silentSynth()
  private fun pass(seconds: Long) = ShadowLooper.idleMainLooper(seconds, TimeUnit.SECONDS)

  @Test fun itAsksForTheSpeakersAndGivesThemBack() {
    synth.play()
    assertEquals(AudioManager.AUDIOFOCUS_GAIN, audio.lastAudioFocusRequest.audioFocusRequest.focusGain)
    assertNull(audio.lastAbandonedAudioFocusRequest)
    val asked = shadowOf(app).nextStartedService
    assertEquals(PlayingService::class.java.name, asked.component!!.className)
    // Android would start it now. It says at once, in a notification, that it plays.
    val service = Robolectric.buildService(PlayingService::class.java, asked).create().startCommand(0, 1)
    val said = shadowOf(service.get()).lastForegroundNotification
    assertEquals(synth.patch.name, said.extras.getString("android.title"))
    assertEquals("Stop", said.actions.single().title)
    synth.stop()
    assertTrue("the last notes were cut", synth.silent.isOn)
    pass(3)
    assertFalse(synth.silent.isOn)
    assertNotNull(audio.lastAbandonedAudioFocusRequest)
    assertEquals(PlayingService::class.java.name, shadowOf(app).nextStoppedService.component!!.className)
    service.destroy()
  }

  @Test fun duringACallItSaysWhyAndStaysQuiet() {
    audio.setNextFocusRequestResponse(AudioManager.AUDIOFOCUS_REQUEST_FAILED)
    synth.play()
    assertFalse(synth.isPlaying || synth.silent.isOn)
    assertTrue(synth.trouble!!.contains("call"))
  }

  @Test fun aCallOrAnotherAppsMusicStopsIt() {
    for (loss in listOf(AudioManager.AUDIOFOCUS_LOSS, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT)) {
      synth.play()
      audio.lastAudioFocusRequest.listener.onAudioFocusChange(loss)
      assertFalse(synth.isPlaying || synth.silent.isOn)
      assertNull("the person knows why", synth.trouble)
    }
  }

  @Test fun aMessagesSoundDoesNotStopIt() {
    synth.play()
    audio.lastAudioFocusRequest.listener.onAudioFocusChange(AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK)
    assertTrue(synth.isPlaying)
  }

  @Test fun pulledHeadphonesStopIt() {
    synth.play()
    app.sendBroadcast(Intent(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
    pass(0)
    assertFalse(synth.isPlaying || synth.silent.isOn)
    // And nobody listens any more once it is quiet.
    assertTrue(shadowOf(app).registeredReceivers.none { it.intentFilter.hasAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY) })
  }

  @Test fun playedAgainAtOnceItGoesOn() {
    synth.play()
    synth.stop()
    synth.play()
    pass(5)
    assertTrue(synth.isPlaying && synth.silent.isOn)
  }
}
