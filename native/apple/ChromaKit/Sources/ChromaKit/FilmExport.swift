import AVFoundation
import Synchronization

/// What a film shows and what its points read. Both are asked for picture by picture, in step.
public protocol FilmScene: Sendable {
  /// Just before the sound of one picture's time is made, once for each and always in order. The picture the points
  /// read from now on, or nil for the one before; and the moment to give the engine a sound of the scene's own.
  func hear(from seconds: Double, frames: Int) async throws -> Pixels?
  /// What is drawn under the points. A part that was broken off is drawn again, so this may go back up to ten seconds.
  func art(at seconds: Double) async throws -> FilmArt
}

/// A picture that stands still. The engine has it already.
public struct StillScene: FilmScene {
  private let art: FilmArt
  public init(_ art: FilmArt) { self.art = art }
  public func hear(from seconds: Double, frames: Int) -> Pixels? { nil }
  public func art(at seconds: Double) -> FilmArt { art }
}

/// Shut while the app is out of sight, when the system takes the video encoder away.
public final class FilmGate: Sendable {
  private let state = Mutex((isOpen: true, shut: 0))
  public init() {}
  public func open() { state.withLock { $0.isOpen = true } }
  public func shut() { state.withLock { if $0.isOpen { $0 = (false, $0.shut + 1) } } }
  var isOpen: Bool { state.withLock { $0.isOpen } }
  /// How often it was shut, to tell whether it was during some work.
  var timesShut: Int { state.withLock { $0.shut } }
}

public struct FilmResult: Equatable, Sendable {
  public let seconds: Double
  /// There was no room for the rest.
  public let isShort: Bool
}

extension Engine {
  /// Plays from the start into a film, as fast as the device can. Only an engine nobody else plays; it needs its
  /// picture first. Leaves nothing behind when it fails or is cancelled.
  public func film(to url: URL, _ plan: FilmPlan, _ scene: some FilmScene, gate: FilmGate = FilmGate(), free: @Sendable (URL) -> Int64 = FilmPlan.free, progress: @escaping @Sendable (FilmProgress) -> Void = { _ in }) async throws -> FilmResult {
    let folder = FilmPlan.workshop.appending(path: UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    var maker = try FilmMaker(engine: self, plan: plan, scene: scene, gate: gate, folder: folder, progress: progress)
    setPlaying(true)
    var isShort = false
    for part in 0..<plan.parts {
      let long = Double(plan.frames(in: part)) / Double(FilmPlan.framesPerSecond), room = free(folder)
      guard plan.hasRoom(for: long, free: room, made: maker.bytes) else {
        if maker.parts.isEmpty { throw RecordingProblem("There is not enough room left on this device.") }
        isShort = true
        break
      }
      // Told before its sound is made, so that the sound can fade out at its end.
      let isLast = plan.isLast(part, free: room, made: maker.bytes)
      do { try await maker.make(part, isLast: isLast) } catch is CancellationError { throw CancellationError() } catch {
        // Something else took the room: what was made before is a film too.
        guard !maker.parts.isEmpty, FilmPlan.free(at: folder) < FilmPlan.spare / 4 else { throw RecordingProblem(error, writing: folder.appending(path: "part")) }
        isShort = true
        break
      }
      if isLast {
        isShort = part < plan.parts - 1
        break
      }
    }
    do { try await maker.join(into: url) } catch {
      try? FileManager.default.removeItem(at: url)
      throw error is CancellationError || Task.isCancelled ? CancellationError() : RecordingProblem(error, writing: url)
    }
    return FilmResult(seconds: Double(maker.frames) / Double(FilmPlan.framesPerSecond), isShort: isShort)
  }
}

extension FilmPlan {
  /// Where the parts are kept until they are joined.
  static let workshop = URL.temporaryDirectory.appending(path: "Films")
  /// What an app that was ended in the middle left behind. Not while a film is made.
  public static func tidy() { try? FileManager.default.removeItem(at: workshop) }
  /// The room on the disk. On an iPhone also what the system would clear away for something a person asked for.
  @Sendable public static func free(at url: URL) -> Int64 {
    #if os(iOS)
    if let room = (try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?.volumeAvailableCapacityForImportantUsage, room > 0 { return room }
    #endif
    return Int64((try? url.resourceValues(forKeys: [.volumeAvailableCapacityKey]))?.volumeAvailableCapacity ?? .max)
  }
}

/// Makes the parts of one film and joins them.
private struct FilmMaker<Scene: FilmScene> {
  let engine: Engine, plan: FilmPlan, scene: Scene, gate: FilmGate, folder: URL
  let progress: @Sendable (FilmProgress) -> Void
  private(set) var parts: [URL] = []
  /// Pictures in the finished parts, and what those take on the disk with their sound.
  private(set) var frames = 0
  private(set) var bytes: Int64 = 0

  private let sound: AVAudioFile, soundURL: URL, block: Int
  private var trails = PointArt(), pace = FilmPace(), state = FilmProgress()
  /// The joining at the end, as a part of the bar.
  private static var joining: Double { 0.02 }

  init(engine: Engine, plan: FilmPlan, scene: Scene, gate: FilmGate, folder: URL, progress: @escaping @Sendable (FilmProgress) -> Void) throws {
    self.engine = engine
    self.plan = plan
    self.scene = scene
    self.gate = gate
    self.folder = folder
    self.progress = progress
    block = Int(engine.sampleRate) / FilmPlan.framesPerSecond
    soundURL = folder.appending(path: "sound.m4a")
    sound = try AVAudioFile(forWriting: soundURL, settings: [
      AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: engine.sampleRate, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: FilmPlan.soundRate,
    ], commonFormat: .pcmFormatFloat32, interleaved: false)
  }

  mutating func make(_ part: Int, isLast: Bool) async throws {
    let url = folder.appending(path: "\(part).mp4"), before = trails, count = plan.frames(in: part)
    var points: [[ScanPoint]] = [] // at each picture whose sound is made: the engine can't go back
    var strange = 0
    while true {
      try await inSight()
      let shut = gate.timesShut, began = Recording.now
      do {
        try await write(url, count, &points, isLast: isLast)
        if gate.timesShut == shut { pace.took(Recording.now - began, for: Double(count) / Double(FilmPlan.framesPerSecond)) }
        break
      } catch {
        try Task.checkCancellation()
        // The encoder was taken away: once more. The app may learn a little later that it is out of sight.
        if gate.timesShut == shut {
          guard Self.wasInterrupted(error), strange < 5 else { throw error }
          strange += 1
          try await Task.sleep(for: .seconds(1))
        }
        trails = before
      }
    }
    parts.append(url)
    frames += count
    bytes = Self.size(soundURL) + parts.reduce(0) { $0 + Self.size($1) }
    tell(0)
  }

  /// One part's pictures into a file of their own, and the sound of those that have none yet.
  private mutating func write(_ url: URL, _ count: Int, _ points: inout [[ScanPoint]], isLast: Bool) async throws {
    try? FileManager.default.removeItem(at: url)
    let writer = try AVAssetWriter(url: url, fileType: .mp4)
    let (input, adaptor) = TakeFile.pictures(plan.width, plan.height, rate: plan.pictureRate, live: false)
    guard writer.canAdd(input) else { throw RecordingProblem("This device can’t make such a video.") }
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? RecordingProblem("The video could not be started.") }
    writer.startSession(atSourceTime: .zero)
    do {
      for nth in 0..<count {
        let at = Double(frames + nth) / Double(FilmPlan.framesPerSecond)
        if nth == points.count { points.append(try await play(from: at, fading: isLast && nth == count - 1)) }
        let art = try await scene.art(at: at)
        let asked = Recording.now
        while !input.isReadyForMoreMediaData {
          try Task.checkCancellation()
          guard writer.status == .writing, gate.isOpen else { throw writer.error ?? RecordingProblem("The video encoder stopped.") }
          // Not for ever: an encoder that gave up is never ready again.
          if Recording.now - asked > 20 { throw RecordingProblem("The video could not be made: its encoder stopped answering.") }
          try await Task.sleep(for: .milliseconds(2))
        }
        try Task.checkCancellation()
        var made: CVPixelBuffer?
        guard let pool = adaptor.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) == kCVReturnSuccess, let made else {
          throw writer.error ?? RecordingProblem("There is not enough memory.")
        }
        // An hour has 108,000 pictures, and what drawing one leaves behind would only go at the end.
        autoreleasepool { art.draw(points[nth], at: at, trails: &trails, into: made) }
        guard adaptor.append(made, withPresentationTime: CMTime(value: CMTimeValue(nth), timescale: CMTimeScale(FilmPlan.framesPerSecond))) else { throw writer.error ?? RecordingProblem("The video could not be written.") }
        if nth % 10 == 0 { tell(nth) }
      }
      input.markAsFinished()
      writer.endSession(atSourceTime: CMTime(value: CMTimeValue(count), timescale: CMTimeScale(FilmPlan.framesPerSecond)))
      await writer.finishWriting()
      if writer.status != .completed { throw writer.error ?? RecordingProblem("The video could not be finished.") }
    } catch {
      if writer.status == .writing { writer.cancelWriting() }
      throw error
    }
  }

  /// The sound of one picture's time, and where the points are at its beginning.
  private func play(from seconds: Double, fading: Bool) async throws -> [ScanPoint] {
    if let pixels = try await scene.hear(from: seconds, frames: block) { engine.setPicture(pixels) }
    guard let buffer = AVAudioPCMBuffer(pcmFormat: sound.processingFormat, frameCapacity: AVAudioFrameCount(block)), let sides = buffer.floatChannelData else { throw RecordingProblem("There is not enough memory.") }
    buffer.frameLength = AVAudioFrameCount(block)
    let points = engine.points()
    engine.render(left: sides[0], right: sides[1], frames: block)
    if fading { Engine.fade(sides, block, over: Int(engine.sampleRate * 0.03)) }
    try sound.write(from: buffer)
    return points
  }

  /// All parts and the sound into one file, as they are: nothing is encoded again.
  mutating func join(into url: URL) async throws {
    sound.close()
    let whole = AVMutableComposition()
    guard let pictures = whole.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid), let heard = whole.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
    else { throw RecordingProblem("The video could not be put together.") }
    var end = CMTime.zero
    for part in parts {
      let asset = AVURLAsset(url: part, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
      guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw RecordingProblem("A part of the video is missing.") }
      let range = try await track.load(.timeRange)
      try pictures.insertTimeRange(range, of: track, at: end)
      end = end + range.duration
    }
    let asset = AVURLAsset(url: soundURL, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    guard let track = try await asset.loadTracks(withMediaType: .audio).first else { throw RecordingProblem("The sound of the video is missing.") }
    try heard.insertTimeRange(CMTimeRange(start: .zero, duration: end), of: track, at: .zero)
    var strange = 0
    while true {
      try await inSight()
      let shut = gate.timesShut
      try? FileManager.default.removeItem(at: url)
      guard let session = AVAssetExportSession(asset: whole, presetName: AVAssetExportPresetPassthrough) else { throw RecordingProblem("The video could not be put together.") }
      session.shouldOptimizeForNetworkUse = plan.playsWhileSent
      do {
        try await session.export(to: url, as: .mp4)
        return
      } catch {
        try Task.checkCancellation()
        if gate.timesShut == shut {
          guard Self.wasInterrupted(error), strange < 5 else { throw error }
          strange += 1
          try await Task.sleep(for: .seconds(1))
        }
      }
    }
  }

  /// Waits until the app is seen again.
  private mutating func inSight() async throws {
    try Task.checkCancellation()
    guard !gate.isOpen else { return }
    state.isWaiting = true
    progress(state)
    while !gate.isOpen { try await Task.sleep(for: .milliseconds(100)) }
    state.isWaiting = false
    progress(state)
  }

  private mutating func tell(_ more: Int) {
    let done = frames + more
    state.done = Double(done) / Double(plan.frames) * (1 - Self.joining)
    state.left = pace.left(Double(plan.frames - done) / Double(FilmPlan.framesPerSecond))
    progress(state)
  }

  private static func wasInterrupted(_ error: any Error) -> Bool {
    // Operation interrupted, or the system's media services started again. By number: a Mac has no name for each.
    (error as? AVError).map { [-11847, -11819].contains($0.code.rawValue) } ?? false
  }
  private static func size(_ url: URL) -> Int64 { Int64((try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0) }
}
