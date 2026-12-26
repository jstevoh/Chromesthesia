import AVFoundation
import MediaToolbox
import Synchronization

/// Takes a video's own sound out of the system's player and gives it to the engine, which plays it with the
/// rest: through the master bus, the limiter and, when asked, the scanner's effects. The player itself
/// stays silent. It is how Safari gives a page a video's sound, too.
///
/// The system calls `prepare` and `take` from threads of its own, never both at once; `take` must not wait.
final class VideoSound: @unchecked Sendable {
  /// The engine, until the video ends. After that nothing is plugged in, so a late start can't cover the next one.
  private let engine: Mutex<Engine?>
  /// Tells which moment of the video is shown now.
  private let output: AVPlayerItemVideoOutput
  /// How the pieces came, for the checks.
  private let pieces = Mutex(Movie.Pieces())
  var measured: Movie.Pieces { pieces.withLock { $0 } }

  // The system's threads' own.
  private var input: EngineInput?
  private var left: [Float] = [], right: [Float] = []
  private var lastEnd = Double.nan

  init(engine: Engine, output: AVPlayerItemVideoOutput) {
    self.engine = Mutex(engine)
    self.output = output
  }

  func end() {
    engine.withLock { engine in
      engine?.plug(nil)
      engine = nil
    }
  }

  /// What the player's item needs to give its sound here. A file may have several tracks; the first is played.
  /// Nil when the system won't, and then the player plays the sound itself.
  func mix(for tracks: [CMPersistentTrackID]) -> AVAudioMix? {
    guard !tracks.isEmpty else { return nil }
    var callbacks = MTAudioProcessingTapCallbacks(
      version: kMTAudioProcessingTapCallbacksVersion_0,
      clientInfo: Unmanaged.passRetained(self).toOpaque(), // let go of in `finalize`
      init: { _, info, storage in storage.pointee = info },
      finalize: { tap in Unmanaged<VideoSound>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).release() },
      prepare: { tap, most, format in VideoSound.of(tap).prepare(Int(most), format.pointee) },
      unprepare: { _ in },
      process: { tap, frames, _, list, framesOut, flagsOut in
        var range = CMTimeRange.invalid, got: CMItemCount = 0
        guard MTAudioProcessingTapGetSourceAudio(tap, frames, list, flagsOut, &range, &got) == noErr else { framesOut.pointee = 0; return }
        VideoSound.of(tap).take(UnsafeMutableAudioBufferListPointer(list), Int(got), range, isFresh: flagsOut.pointee & UInt32(kMTAudioProcessingTapFlag_StartOfStream) != 0)
        framesOut.pointee = got
      })
    var tap: MTAudioProcessingTap?
    guard MTAudioProcessingTapCreate(kCFAllocatorDefault, &callbacks, MTAudioProcessingTapCreationFlags(kMTAudioProcessingTapCreationFlag_PreEffects), &tap) == noErr, let tap else { return nil }
    let mix = AVMutableAudioMix()
    mix.inputParameters = tracks.enumerated().map { nth, track in
      let parameters = AVMutableAudioMixInputParameters()
      parameters.trackID = track
      if nth == 0 { parameters.audioTapProcessor = tap } else { parameters.setVolume(0, at: .zero) }
      return parameters
    }
    return mix
  }

  private static func of(_ tap: MTAudioProcessingTap) -> VideoSound {
    Unmanaged<VideoSound>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).takeUnretainedValue()
  }

  private func prepare(_ most: Int, _ format: AudioStreamBasicDescription) {
    input = nil
    lastEnd = .nan
    guard format.mFormatID == kAudioFormatLinearPCM, format.mFormatFlags & kAudioFormatFlagIsFloat != 0, format.mBitsPerChannel == 32 else { return }
    left = [Float](repeating: 0, count: most)
    right = left
    engine.withLock { engine in
      guard let engine else { return }
      let made = engine.input(sampleRate: format.mSampleRate)
      input = made
      engine.plug(made)
    }
  }

  private func take(_ sides: UnsafeMutableAudioBufferListPointer, _ frames: Int, _ range: CMTimeRange, isFresh: Bool) {
    guard let input else { return } // of a kind the engine can't read: the player plays it
    let start = range.start.seconds, end = range.end.seconds, frames = min(frames, left.count)
    // While it stands still the system goes on asking, for no time at all.
    if frames > 0, range.duration.seconds > 0, end.isFinite, start.isFinite {
      left.withUnsafeMutableBufferPointer { left in right.withUnsafeMutableBufferPointer { right in Self.read(sides, frames, left, right) } }
      let jumps = isFresh || !(abs(start - lastEnd) < 0.002)
      // The picture's clock says when it is heard. Just after a jump that clock can still stand at the old place.
      // It has to leave the engine sooner than that, by the way from there to the ear.
      let latency = engine.withLockIfAvailable { $0?.latency ?? 0 } ?? 0 // held only while the video ends
      let ahead = end - output.itemTime(forHostTime: CACurrentMediaTime()).seconds - latency
      left.withUnsafeBufferPointer { left in right.withUnsafeBufferPointer { right in
        input.write(left: left.baseAddress!, right: right.baseAddress!, frames: frames, ahead: ahead > 0 && ahead < 2 ? ahead : 0, isFresh: jumps)
      } }
      lastEnd = end
      _ = pieces.withLockIfAvailable { $0.add(frames, ahead: ahead, jumps: jumps) }
    }
    for side in sides { if let data = side.mData { memset(data, 0, Int(side.mDataByteSize)) } }
  }

  /// Any number of channels as two, mixed as a browser does.
  private static func read(_ sides: UnsafeMutableAudioBufferListPointer, _ frames: Int, _ left: UnsafeMutableBufferPointer<Float>, _ right: UnsafeMutableBufferPointer<Float>) {
    let isWoven = sides.count == 1, channels = isWoven ? Int(sides[0].mNumberChannels) : sides.count
    func channel(_ nth: Int) -> UnsafeMutablePointer<Float>? {
      guard nth < channels else { return nil }
      let data = sides[isWoven ? 0 : nth].mData?.assumingMemoryBound(to: Float.self)
      return isWoven ? data.map { $0 + nth } : data
    }
    let step = isWoven ? channels : 1
    guard let first = channel(0) else { return }
    let second = channel(1) ?? first
    for k in 0..<frames { left[k] = first[k * step]; right[k] = second[k * step] }
    // Left, right, middle, bass, and the two behind.
    guard channels == 6, let middle = channel(2), let backLeft = channel(4), let backRight = channel(5) else { return }
    for k in 0..<frames {
      left[k] += 0.7071 * (middle[k * step] + backLeft[k * step])
      right[k] += 0.7071 * (middle[k * step] + backRight[k * step])
    }
  }
}
