#if os(macOS)
import AVFoundation
import CoreAudio
import Synchronization

/// The way to the speakers, for a program that has no sound of its own to mix with. It opens the device the program
/// names, or the Mac's own choice, and leaves it to every other program as well. It asks for nothing until `start`.
public final class Speakers: @unchecked Sendable { // all below `queue` is used on it alone
  /// All that goes out, for a recording: on a thread of the system's, not the audio thread.
  public typealias Ear = @Sendable (AVAudioPCMBuffer, AVAudioTime) -> Void
  private let synth: Chromesthesia
  /// The system's audio can take seconds to answer, so it is never asked on the program's own thread.
  private let queue = DispatchQueue(label: "org.omnibrains.chromesthesia.inside.speakers", qos: .userInitiated)
  private var audio: AVAudioEngine?, source: AVAudioSourceNode?, device: AudioDeviceID?, ear: Ear?
  private var isWanted = false, watching: (any NSObjectProtocol)?
  private var trouble: @Sendable (String) -> Void = { _ in }

  public init(_ synth: Chromesthesia) { self.synth = synth }
  deinit { if let watching { NotificationCenter.default.removeObserver(watching) } }

  /// `device` nil is the Mac's own choice, and follows it when that changes. `trouble` is told, at any time until `stop`, why there is no
  /// sound. `done` is called once, with whether there is.
  public func start(on device: AudioDeviceID? = nil, trouble: @escaping @Sendable (String) -> Void, done: @escaping @Sendable (Bool) -> Void = { _ in }) {
    queue.async { [self] in
      self.trouble = trouble
      isWanted = true
      if device != self.device { close() }
      self.device = device
      done(open())
    }
  }
  /// At once: `Chromesthesia.stop` lets the notes ring out, so give it a few seconds first.
  public func stop() {
    queue.async { [self] in
      isWanted = false
      close()
    }
  }
  public func listen(_ ear: Ear?) {
    queue.async { [self] in
      if self.ear != nil { source?.removeTap(onBus: 0) }
      self.ear = ear
      hear()
    }
  }
  private func hear() { if let ear { source?.installTap(onBus: 0, bufferSize: 4096, format: nil, block: ear) } }

  private func open() -> Bool {
    do {
      if audio == nil { try make() }
      if let audio, !audio.isRunning { try audio.start() }
      return true
    } catch {
      close()
      trouble("Chromesthesia can’t reach the speakers: \(error.localizedDescription)")
      return false
    }
  }
  private func close() {
    if let watching { NotificationCenter.default.removeObserver(watching) }
    watching = nil
    audio?.stop()
    audio = nil
    source = nil
  }

  private func make() throws {
    let audio = AVAudioEngine(), synth = synth, format = AVAudioFormat(standardFormatWithSampleRate: synth.sampleRate, channels: 2)!
    if let device { try audio.outputNode.auAudioUnit.setDeviceID(device) }
    let source = AVAudioSourceNode(format: format) { _, stamp, frames, buffers in
      let sides = UnsafeMutableAudioBufferListPointer(buffers), time = stamp.pointee
      guard sides.count == 2, let left = sides[0].mData, let right = sides[1].mData else { return kAudioUnitErr_FormatNotSupported }
      synth.render(left: left.assumingMemoryBound(to: Float.self), right: right.assumingMemoryBound(to: Float.self), frames: Int(frames),
        at: time.mFlags.contains(.hostTimeValid) ? AVAudioTime.seconds(forHostTime: time.mHostTime) : nil)
      return noErr
    }
    audio.attach(source)
    audio.connect(source, to: audio.mainMixerNode, format: format)
    self.audio = audio
    self.source = source
    hear()
    // Other speakers, or another rate: the audio engine has stopped itself.
    watching = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: audio, queue: nil) { [weak self] _ in
      guard let self else { return }
      queue.async { [self] in if isWanted { _ = open() } }
    }
  }
}

/// This program as Core Audio knows it. A tap on the Mac's sound that leaves it out hears all that plays but Chromesthesia, so that
/// ChromaGlass doesn't dance to its own synth: `CATapDescription(stereoGlobalTapButExcludeProcesses: [us])`. A web view plays from a
/// process of its own, so what the program's pages play is still heard.
public enum OurSound {
  /// nil until this program has first reached for its sound: ask when `Speakers.start` is done.
  public static var process: AudioObjectID? {
    var ours = getpid(), found = AudioObjectID(kAudioObjectUnknown), size = UInt32(MemoryLayout<AudioObjectID>.size)
    var place = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyTranslatePIDToProcessObject, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    let status = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &place, UInt32(MemoryLayout<pid_t>.size), &ours, &size, &found)
    return status == noErr && found != kAudioObjectUnknown ? found : nil
  }
}
#endif
