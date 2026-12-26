import AVFoundation
import ChromaKit
import Synchronization

/// The way to the speakers. The sound plays with the silent switch on and goes on in the
/// background; it stops for a call and when headphones are pulled out, as music does.
@MainActor
final class AudioOutput {
  /// The sound had to stop. What it says is nil when the person knows why.
  var onStop: (String?) -> Void = { _ in }
  /// iOS restarted its audio service: whatever plays sound or video has to be made again.
  var onRestart: () -> Void = {}

  private let speakers: Speakers
  /// From Play to Stop.
  private var isWanted = false
  private var resting: Task<Void, Never>?
  private var watching: [any NSObjectProtocol] = []

  /// Seconds that the speakers have gone on without the engine since the first Play: a busy device drops
  /// sound, and what was played while it was stopped is missing too.
  var missed: Double { speakers.count.missed }
  /// Seconds of sound the speakers have taken, to ask from any thread.
  var played: @Sendable () -> Double { { [count = speakers.count] in count.played } }

  init(engine: Engine) {
    speakers = Speakers(engine: engine)
    watch()
  }

  /// Returns at once. Tells later that the sound has started, with nil, or why it could not.
  func start(_ done: @escaping @MainActor (String?) -> Void) {
    resting?.cancel()
    isWanted = true
    speakers.start { trouble in Task { @MainActor in done(trouble) } }
  }

  /// Lets the last notes ring out, then gives the speakers back, which saves the battery.
  func stopWhenQuiet() {
    resting?.cancel()
    isWanted = false
    resting = Task { [weak self] in
      try? await Task.sleep(for: .seconds(2))
      guard !Task.isCancelled else { return }
      self?.speakers.stop()
    }
  }

  /// Gives all that goes to the speakers to `ear` too, until it is called with nil.
  func listen(_ ear: Speakers.Ear?) { speakers.listen(ear) }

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
    on(.AVAudioEngineConfigurationChange, nil) { me, _ in
      guard me.isWanted else { return }
      me.start { [weak me] why in if why != nil { me?.onStop("The speakers changed and the sound could not go on. Press Play to try again.") } }
    }
    #if os(iOS)
    on(AVAudioSession.interruptionNotification, nil) { me, told in
      if told[AVAudioSessionInterruptionTypeKey] == AVAudioSession.InterruptionType.began.rawValue { me.onStop(nil) }
    }
    on(AVAudioSession.routeChangeNotification, nil) { me, told in
      if told[AVAudioSessionRouteChangeReasonKey] == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { me.onStop(nil) }
    }
    // Rare. Every audio object made before it is dead, and Apple asks apps to wait for the person before they play again.
    on(AVAudioSession.mediaServicesWereResetNotification, nil) { me, _ in
      me.speakers.forget()
      me.onRestart()
      me.onStop("The system restarted its sound. Press Play to go on.")
    }
    #endif
  }
}

/// The system's audio, on a thread of its own and only from the first Play on. Every call here
/// asks the system's audio service, which can take seconds to answer. Asked on the main thread the
/// screen stood still. After about 20 s without an answer Apple's code aborts the app, so it is not
/// asked while the app opens, when a phone is busiest.
final class Speakers: @unchecked Sendable {
  typealias Ear = @Sendable (AVAudioPCMBuffer, AVAudioTime) -> Void
  fileprivate let count: Count
  private let engine: Engine
  private let queue = DispatchQueue(label: "org.omnibrains.chromesthesia.speakers", qos: .userInitiated)
  // The queue's own.
  private var audio: AVAudioEngine?
  private var source: AVAudioSourceNode?
  private var ear: Ear?
  #if DEBUG && os(iOS)
  /// For PlayTests: an engine from before the restart, which no longer starts.
  private weak var dead: AVAudioEngine?
  private var hasRestarted = false
  #endif

  init(engine: Engine) {
    self.engine = engine
    count = Count(sampleRate: engine.sampleRate)
  }

  func start(_ done: @escaping @Sendable (String?) -> Void) {
    queue.async { [self] in
      #if DEBUG // PlayTests makes the service slow: -speakersWait 90
      if audio == nil { Thread.sleep(forTimeInterval: UserDefaults.standard.double(forKey: "speakersWait")) }
      #endif
      do {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, mode: .default)
        try session.setPreferredIOBufferDuration(0.01)
        try session.setActive(true)
        #endif
        if self.audio == nil {
          self.audio = made()
          hear()
        }
        guard let audio = self.audio else { return }
        #if DEBUG && os(iOS)
        if audio === dead { throw LiveTrouble("it is from before the restart") }
        restartsSoon()
        #endif
        if !audio.isRunning { try audio.start() }
        engine.latency = audio.outputNode.presentationLatency // another pair of headphones comes this way too
        done(nil)
      } catch { done(error.localizedDescription) }
    }
  }

  func stop() {
    queue.async { [self] in
      audio?.stop()
      #if os(iOS)
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      #endif
    }
  }

  /// Lets go of what the system made, so that the next Play makes it again. The ear stays.
  func forget() {
    queue.async { [self] in
      audio = nil
      source = nil
    }
  }
  #if DEBUG && os(iOS)
  /// PlayTests can't restart the system's service: -soundRestarts 4 does what it does to the app, once, 4 s after Play.
  private func restartsSoon() {
    let wait = UserDefaults.standard.double(forKey: "soundRestarts")
    guard wait > 0, !hasRestarted else { return }
    hasRestarted = true
    queue.asyncAfter(deadline: .now() + wait) { [self] in
      audio?.stop()
      dead = audio
      DispatchQueue.main.async { NotificationCenter.default.post(name: AVAudioSession.mediaServicesWereResetNotification, object: nil) }
    }
  }
  #endif

  func listen(_ ear: Ear?) {
    queue.async { [self] in
      if self.ear != nil { source?.removeTap(onBus: 0) }
      self.ear = ear
      hear()
    }
  }
  private func hear() {
    if let ear { source?.installTap(onBus: 0, bufferSize: 4096, format: nil, block: ear) }
  }

  private func made() -> AVAudioEngine {
    let audio = AVAudioEngine(), engine = engine, count = count
    let format = AVAudioFormat(standardFormatWithSampleRate: engine.sampleRate, channels: 2)!
    let source = AVAudioSourceNode(format: format) { _, time, frames, buffers in
      count.add(Int(frames))
      let sides = UnsafeMutableAudioBufferListPointer(buffers)
      guard sides.count == 2, let left = sides[0].mData, let right = sides[1].mData else { return kAudioUnitErr_FormatNotSupported }
      let given = time.pointee.mFlags.contains(.hostTimeValid) ? HostClock.seconds(time.pointee.mHostTime) : HostClock.now
      engine.render(left: left.assumingMemoryBound(to: Float.self), right: right.assumingMemoryBound(to: Float.self), frames: Int(frames), heardAt: given + engine.latency)
      return noErr
    }
    self.source = source
    audio.attach(source)
    audio.connect(source, to: audio.mainMixerNode, format: format)
    return audio
  }
}

/// How much sound the speakers have taken, for the UI test. The sound's own thread writes it.
private final class Count: Sendable {
  private let sampleRate: Double
  private let began = Atomic<UInt64>(0), frames = Atomic<Int>(0)

  init(sampleRate: Double) { self.sampleRate = sampleRate }

  func add(_ more: Int) {
    if began.load(ordering: .relaxed) == 0 { began.store(mach_absolute_time(), ordering: .relaxed) }
    frames.add(more, ordering: .relaxed)
  }
  var played: Double { Double(frames.load(ordering: .relaxed)) / sampleRate }
  var missed: Double {
    let first = began.load(ordering: .relaxed)
    guard first > 0 else { return 0 }
    return AVAudioTime.seconds(forHostTime: mach_absolute_time() - first) - played
  }
}
