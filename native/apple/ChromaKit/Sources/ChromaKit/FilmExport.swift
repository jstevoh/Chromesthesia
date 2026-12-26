import AVFoundation
import Synchronization

/// What a film shows and what its points read. Both are asked for picture by picture, in step.
public protocol FilmScene: Sendable {
  /// Just before the sound of one picture's time is made, once for each and always in order. The picture the points
  /// read from now on, a video's next frame, or nil for the one before; and the moment to give the engine a sound of the scene's own.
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
      let room = free(folder)
      guard plan.canStart(part, free: room, made: maker.bytes) else {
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

/// The system took the video encoder or decoder away.
private func wasInterrupted(_ error: any Error) -> Bool {
  // Operation interrupted, or the system's media services started again. By number: a Mac has no name for each.
  (error as? AVError).map { [-11847, -11819].contains($0.code.rawValue) } ?? false
}

extension FilmScene {
  /// What is heard next, for a sound alone: it waits while the app is out of sight, where no video can be read.
  func hear(from seconds: Double, frames: Int, gate: FilmGate) async throws -> Pixels? {
    var strange = 0
    while true {
      while !gate.isOpen { try await Task.sleep(for: .milliseconds(100)) }
      let shut = gate.timesShut
      do { return try await hear(from: seconds, frames: frames) } catch {
        try Task.checkCancellation()
        guard gate.timesShut == shut else { continue }
        guard wasInterrupted(error), strange < 5 else { throw error }
        strange += 1
        try await Task.sleep(for: .seconds(1))
      }
    }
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
    var scans: [Scan] = [] // at each picture whose sound is made: the engine can't go back
    var strange = 0
    while true {
      try await inSight()
      let shut = gate.timesShut, began = Recording.now
      do {
        try await write(url, count, &scans, isLast: isLast)
        if gate.timesShut == shut { pace.took(Recording.now - began, for: Double(count) / Double(FilmPlan.framesPerSecond)) }
        break
      } catch {
        try Task.checkCancellation()
        // The encoder was taken away: once more. The app may learn a little later that it is out of sight.
        if gate.timesShut == shut {
          guard wasInterrupted(error), strange < 5 else { throw error }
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
  private mutating func write(_ url: URL, _ count: Int, _ scans: inout [Scan], isLast: Bool) async throws {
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
        guard gate.isOpen else { throw RecordingProblem("The app is out of sight.") } // then make() draws the part again
        if nth == scans.count { scans.append(try await play(from: at, fading: isLast && nth == count - 1)) }
        let art = try await scene.art(at: at)
        let asked = Recording.now
        while !input.isReadyForMoreMediaData {
          try Task.checkCancellation()
          guard writer.status == .writing else { throw writer.error ?? RecordingProblem("The video encoder stopped.") }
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
        autoreleasepool { art.draw(scans[nth].points, playhead: scans[nth].playhead, at: at, trails: &trails, into: made) }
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
  private func play(from seconds: Double, fading: Bool) async throws -> Scan {
    if let pixels = try await scene.hear(from: seconds, frames: block) { engine.setFrame(pixels, at: seconds) }
    guard let buffer = AVAudioPCMBuffer(pcmFormat: sound.processingFormat, frameCapacity: AVAudioFrameCount(block)), let sides = buffer.floatChannelData else { throw RecordingProblem("There is not enough memory.") }
    buffer.frameLength = AVAudioFrameCount(block)
    let scan = engine.scan()
    engine.render(left: sides[0], right: sides[1], frames: block)
    if fading { Engine.fade(sides, block, over: Int(engine.sampleRate * 0.03)) }
    try sound.write(from: buffer)
    return scan
  }

  /// All parts and the sound into one file, as they are: nothing is encoded again.
  mutating func join(into url: URL) async throws {
    sound.close()
    var strange = 0
    while true {
      try await inSight()
      let shut = gate.timesShut
      do { return try await weave(into: url) } catch {
        try Task.checkCancellation()
        if gate.timesShut == shut {
          guard wasInterrupted(error), strange < 5 else { throw error }
          strange += 1
          try await Task.sleep(for: .seconds(1))
        }
      }
    }
  }

  /// One track of each, without a seam. A composition of the parts would be less to write, but its film is a list of
  /// cuts, one for each part, and YouTube asks for a file without such a list.
  private func weave(into url: URL) async throws {
    try? FileManager.default.removeItem(at: url)
    let end = CMTime(value: CMTimeValue(frames), timescale: CMTimeScale(FilmPlan.framesPerSecond)), soundEnd = end + CMTime(value: 1, timescale: 1)
    var pictures = try await Packets(parts, .video), heard = try await Packets([soundURL], .audio)
    let writer = try AVAssetWriter(url: url, fileType: .mp4)
    let inputs = [AVAssetWriterInput(mediaType: .video, outputSettings: nil, sourceFormatHint: pictures.format), AVAssetWriterInput(mediaType: .audio, outputSettings: nil, sourceFormatHint: heard.format)]
    for input in inputs {
      input.expectsMediaDataInRealTime = false
      guard writer.canAdd(input) else { throw RecordingProblem("The video could not be put together.") }
      writer.add(input)
    }
    writer.shouldOptimizeForNetworkUse = plan.playsWhileSent
    guard writer.startWriting() else { throw writer.error ?? RecordingProblem("The video could not be put together.") }
    writer.startSession(atSourceTime: .zero)
    do {
      // The writer weaves both sides and may refuse one until it has more of the other, or is told that no more comes.
      var isOver = [false, false], asked = Recording.now
      while isOver.contains(false) {
        try Task.checkCancellation()
        guard let side = (0..<2).first(where: { !isOver[$0] && inputs[$0].isReadyForMoreMediaData }) else {
          guard writer.status == .writing else { throw writer.error ?? RecordingProblem("The video could not be put together.") }
          if Recording.now - asked > 20 { throw RecordingProblem("The video could not be put together: the system stopped answering.") }
          try await Task.sleep(for: .milliseconds(2))
          continue
        }
        asked = Recording.now
        // A film that ended early may have more sound than pictures. Not cut at the end itself: a packet's sound comes
        // later than its own time says.
        if let next = side == 0 ? try await pictures.next() : try await heard.next(), CMSampleBufferGetPresentationTimeStamp(next) < soundEnd {
          guard inputs[side].append(next) else { throw writer.error ?? RecordingProblem("The video could not be put together.") }
        } else {
          inputs[side].markAsFinished()
          isOver[side] = true
        }
      }
      writer.endSession(atSourceTime: end)
      await writer.finishWriting()
      if writer.status != .completed { throw writer.error ?? RecordingProblem("The video could not be put together.") }
    } catch {
      if writer.status == .writing { writer.cancelWriting() }
      throw error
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

  private static func size(_ url: URL) -> Int64 { Int64((try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0) }
}

/// What the encoder made, read out of files as if they were one.
private struct Packets {
  let format: CMFormatDescription
  private var files: ArraySlice<URL>, output: AVAssetReaderTrackOutput?, reader: AVAssetReader?
  private let kind: AVMediaType
  /// Where the file that is read begins, and where the next one will.
  private var start = CMTime.zero, end = CMTime.zero

  init(_ files: [URL], _ kind: AVMediaType) async throws {
    guard let first = files.first, let track = try await AVURLAsset(url: first).loadTracks(withMediaType: kind).first, let format = try await track.load(.formatDescriptions).first
    else { throw RecordingProblem("A part of the video is missing.") }
    self.format = format
    self.files = files[...]
    self.kind = kind
  }

  mutating func next() async throws -> CMSampleBuffer? {
    while true {
      if let next = output?.copyNextSampleBuffer() {
        if CMSampleBufferGetNumSamples(next) > 0 { return try later(next) }
      } else {
        if let reader, reader.status != .completed { throw reader.error ?? RecordingProblem("A part of the video can’t be read.") }
        guard let url = files.popFirst() else { return nil }
        let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
        guard let track = try await asset.loadTracks(withMediaType: kind).first else { throw RecordingProblem("A part of the video is missing.") }
        start = end
        end = start + (try await track.load(.timeRange)).duration
        let reader = try AVAssetReader(asset: asset), output = AVAssetReaderTrackOutput(track: track, outputSettings: nil)
        output.alwaysCopiesSampleData = false
        reader.add(output)
        guard reader.startReading() else { throw reader.error ?? RecordingProblem("A part of the video can’t be read.") }
        self.reader = reader
        self.output = output
      }
    }
  }

  /// The same, at its place in the whole.
  private func later(_ buffer: CMSampleBuffer) throws -> CMSampleBuffer {
    if start == .zero { return buffer }
    var count = 0
    CMSampleBufferGetSampleTimingInfoArray(buffer, entryCount: 0, arrayToFill: nil, entriesNeededOut: &count)
    var times = [CMSampleTimingInfo](repeating: CMSampleTimingInfo(), count: count)
    CMSampleBufferGetSampleTimingInfoArray(buffer, entryCount: count, arrayToFill: &times, entriesNeededOut: &count)
    for i in times.indices {
      times[i].presentationTimeStamp = times[i].presentationTimeStamp + start
      if times[i].decodeTimeStamp.isValid { times[i].decodeTimeStamp = times[i].decodeTimeStamp + start }
    }
    var made: CMSampleBuffer?
    guard CMSampleBufferCreateCopyWithNewTiming(allocator: nil, sampleBuffer: buffer, sampleTimingEntryCount: count, sampleTimingArray: times, sampleBufferOut: &made) == noErr, let made else { throw RecordingProblem("There is not enough memory.") }
    return made
  }
}
