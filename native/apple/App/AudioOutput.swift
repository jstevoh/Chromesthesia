import AVFoundation
import ChromaKit

/// The way to the speakers. The sound plays with the silent switch on and goes on in the
/// background; it stops for a call and when headphones are pulled out, as music does.
@MainActor
final class AudioOutput {
  /// The sound had to stop. What it says is nil when the person knows why.
  var onStop: (String?) -> Void = { _ in }

  private let engine: Engine
  private let audio = AVAudioEngine()
  private var resting: Task<Void, Never>?
  private var watching: [any NSObjectProtocol] = []

  init(engine: Engine) {
    self.engine = engine
    let format = AVAudioFormat(standardFormatWithSampleRate: engine.sampleRate, channels: 2)!
    let source = Self.source(engine, format)
    audio.attach(source)
    audio.connect(source, to: audio.mainMixerNode, format: format)
    watch()
  }

  /// Made outside the main actor: what it is given runs on the audio thread.
  private nonisolated static func source(_ engine: Engine, _ format: AVAudioFormat) -> AVAudioSourceNode {
    AVAudioSourceNode(format: format) { _, time, frames, buffers in
      let sides = UnsafeMutableAudioBufferListPointer(buffers)
      guard sides.count == 2, let left = sides[0].mData, let right = sides[1].mData else { return kAudioUnitErr_FormatNotSupported }
      let given = time.pointee.mFlags.contains(.hostTimeValid) ? HostClock.seconds(time.pointee.mHostTime) : HostClock.now
      engine.render(left: left.assumingMemoryBound(to: Float.self), right: right.assumingMemoryBound(to: Float.self), frames: Int(frames), heardAt: given + engine.latency)
      return noErr
    }
  }

  func start() throws {
    resting?.cancel()
    #if os(iOS)
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playback, mode: .default)
    try session.setPreferredIOBufferDuration(0.01)
    try session.setActive(true)
    #endif
    if !audio.isRunning { try audio.start() }
    engine.latency = audio.outputNode.presentationLatency
  }

  /// Lets the last notes ring out, then gives the speakers back, which saves the battery.
  func stopWhenQuiet() {
    resting?.cancel()
    resting = Task { [weak self] in
      try? await Task.sleep(for: .seconds(2))
      guard !Task.isCancelled else { return }
      self?.audio.stop()
      #if os(iOS)
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      #endif
    }
  }

  private func watch() {
    let center = NotificationCenter.default
    func on(_ name: Notification.Name, _ object: Any?, _ act: @escaping @MainActor (AudioOutput, [String: UInt]) -> Void) {
      watching.append(center.addObserver(forName: name, object: object, queue: .main) { [weak self] note in
        // The keys' values as plain numbers, which may cross to the main actor.
        let told = (note.userInfo ?? [:]).reduce(into: [String: UInt]()) { if let key = $1.key as? String, let n = $1.value as? UInt { $0[key] = n } }
        MainActor.assumeIsolated { if let self { act(self, told) } }
      })
    }
    // Other speakers, or another sample rate: the audio engine has stopped itself.
    on(.AVAudioEngineConfigurationChange, audio) { me, _ in
      guard me.resting == nil || me.resting?.isCancelled == true else { return }
      do { try me.audio.start() } catch { me.onStop("The speakers changed and the sound could not go on. Press Play to try again.") }
    }
    #if os(iOS)
    on(AVAudioSession.interruptionNotification, nil) { me, told in
      if told[AVAudioSessionInterruptionTypeKey] == AVAudioSession.InterruptionType.began.rawValue { me.onStop(nil) }
    }
    on(AVAudioSession.routeChangeNotification, nil) { me, told in
      if told[AVAudioSessionRouteChangeReasonKey] == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { me.onStop(nil) }
    }
    #endif
  }
}
