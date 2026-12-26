import AVFoundation
import Synchronization

/// What went wrong with a recording, in words for the person.
public struct RecordingProblem: LocalizedError, Sendable {
  public let errorDescription: String?
  init(_ words: String) { errorDescription = words }
  /// The system's own words, or that the disk is full, which it says in many ways.
  init(_ error: (any Error)?, writing url: URL) {
    let free = (try? url.deletingLastPathComponent().resourceValues(forKeys: [.volumeAvailableCapacityKey]))?.volumeAvailableCapacity
    self.init(free.map { $0 < 20_000_000 } == true ? "There is no room left on this device." : error?.localizedDescription ?? "The file could not be written.")
  }
}

/// A file being made: sound alone, as WAV with 24 bits like the web app's, or a film with the
/// sound in it, as MP4. Used by one thread at a time.
final class TakeFile {
  static let framesPerSecond = 30

  let url: URL
  private let sampleRate: Double
  private let sound: AVAudioFile?
  private let film: Film?
  /// Samples written to each side.
  private(set) var samples: Int64 = 0
  /// Pictures the encoder was behind for, for the checks.
  private(set) var refused = 0
  private var picturesEnded = false, soundEnded = false
  private var trails = PointArt()
  /// The last picture the encoder took, and when it is shown.
  private var last: (picture: CVPixelBuffer, at: Double)?

  private struct Film {
    let writer: AVAssetWriter, sound: AVAssetWriterInput, pictures: AVAssetWriterInput, adaptor: AVAssetWriterInputPixelBufferAdaptor
  }

  /// `live` drops a picture when the encoder is behind, where an export waits.
  init(_ url: URL, sampleRate: Double, size: (width: Int, height: Int)?, live: Bool) throws {
    self.url = url
    self.sampleRate = sampleRate
    try? FileManager.default.removeItem(at: url)
    guard let size else {
      film = nil
      sound = try AVAudioFile(forWriting: url, settings: [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: sampleRate, AVNumberOfChannelsKey: 2, AVLinearPCMBitDepthKey: 24,
        AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
      ], commonFormat: .pcmFormatFloat32, interleaved: false)
      return
    }
    let writer = try AVAssetWriter(url: url, fileType: .mp4)
    let sound = AVAssetWriterInput(mediaType: .audio, outputSettings: [
      AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: sampleRate, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 256_000,
    ])
    let pictures = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: size.width, AVVideoHeightKey: size.height,
      AVVideoColorPropertiesKey: [
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
      ],
      // Six bits a pixel each second: 12 Mbit/s for 1080 by 1920.
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: size.width * size.height * 6, AVVideoMaxKeyFrameIntervalDurationKey: 2],
    ])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: pictures, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: size.width, kCVPixelBufferHeightKey as String: size.height,
      kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
    ])
    for input in [pictures, sound] {
      input.expectsMediaDataInRealTime = live
      guard writer.canAdd(input) else { throw RecordingProblem("This device can’t make such a video.") }
      writer.add(input)
    }
    writer.shouldOptimizeForNetworkUse = true // it plays while it is still being sent
    guard writer.startWriting() else { throw RecordingProblem(writer.error, writing: url) }
    writer.startSession(atSourceTime: .zero)
    film = Film(writer: writer, sound: sound, pictures: pictures, adaptor: adaptor)
    self.sound = nil
  }

  /// Whether the encoder can take more; WAV always can.
  var takesSound: Bool { film?.sound.isReadyForMoreMediaData ?? true }
  var takesPictures: Bool { film?.pictures.isReadyForMoreMediaData ?? false }

  /// Whether the encoder still works. One that gave up is never ready again.
  func check() throws {
    if let film, film.writer.status != .writing { throw RecordingProblem(film.writer.error, writing: url) }
  }

  /// The next of the sound.
  func add(_ buffer: AVAudioPCMBuffer) throws {
    guard buffer.frameLength > 0 else { return }
    if let film {
      guard film.writer.status == .writing else { throw RecordingProblem(film.writer.error, writing: url) }
      // Live, what an encoder that is behind can't take is left out, and the rest keeps its time.
      if film.sound.isReadyForMoreMediaData, let packed = packed(buffer), !film.sound.append(packed) { throw RecordingProblem(film.writer.error, writing: url) }
    } else {
      do { try sound?.write(from: buffer) } catch { throw RecordingProblem(error, writing: url) }
    }
    samples += Int64(buffer.frameLength)
  }

  func add(_ points: [ScanPoint], on art: FilmArt, at seconds: Double) throws {
    guard let film, film.pictures.isReadyForMoreMediaData, let pool = film.adaptor.pixelBufferPool else { return refused += 1 }
    var made: CVPixelBuffer?
    guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) == kCVReturnSuccess, let made else { return }
    art.draw(points, at: seconds, trails: &trails, into: made)
    // The first is shown from the very start, also when the encoder refused those before it: until its first
    // picture a film has none at all, not even for its thumbnail.
    try append(made, at: last == nil ? 0 : seconds)
  }

  private func append(_ picture: CVPixelBuffer, at seconds: Double) throws {
    guard let film else { return }
    if !film.adaptor.append(picture, withPresentationTime: CMTime(seconds: seconds, preferredTimescale: 48000)) { throw RecordingProblem(film.writer.error, writing: url) }
    last = (picture, seconds)
  }

  /// Until the encoder has caught up, but not for ever.
  private func untilItTakesPictures() async throws {
    let asked = Recording.now
    while !takesPictures, film?.writer.status == .writing, Recording.now - asked < 5 { try await Task.sleep(for: .milliseconds(5)) }
  }

  /// Gives a film that ends before the encoder took a picture this one.
  func needsPicture(_ points: [ScanPoint], on art: FilmArt) async throws {
    guard film != nil, last == nil else { return }
    try await untilItTakesPictures()
    try add(points, on: art, at: 0)
  }

  /// The last picture stays until the sound ends, also when the encoder was too far behind for those after it.
  private func holdLastPicture() async throws {
    let end = Double(samples) / sampleRate - 1 / Double(Self.framesPerSecond)
    guard !picturesEnded, let last, end - last.at > 0.001 else { return }
    try await untilItTakesPictures()
    if takesPictures { try append(last.picture, at: end) }
  }

  /// No picture comes any more, so the encoder must not wait for one.
  func endPictures() {
    if let film, !picturesEnded { film.pictures.markAsFinished() }
    picturesEnded = true
  }

  /// The same for the sound.
  func endSound() {
    if let film, !soundEnded { film.sound.markAsFinished() }
    soundEnded = true
  }

  func close() async throws {
    sound?.close()
    guard let film else { return }
    endSound()
    try await holdLastPicture()
    endPictures()
    film.writer.endSession(atSourceTime: CMTime(value: samples, timescale: Int32(sampleRate)))
    await film.writer.finishWriting()
    if film.writer.status != .completed { throw RecordingProblem(film.writer.error, writing: url) }
  }

  /// Stops and leaves nothing behind.
  func discard() {
    sound?.close()
    film?.writer.cancelWriting()
    try? FileManager.default.removeItem(at: url)
  }

  private func packed(_ buffer: AVAudioPCMBuffer) -> CMSampleBuffer? {
    let rate = Int32(sampleRate)
    var timing = CMSampleTimingInfo(duration: CMTime(value: 1, timescale: rate), presentationTimeStamp: CMTime(value: samples, timescale: rate), decodeTimeStamp: .invalid)
    var made: CMSampleBuffer?
    guard CMSampleBufferCreate(allocator: nil, dataBuffer: nil, dataReady: false, makeDataReadyCallback: nil, refcon: nil, formatDescription: buffer.format.formatDescription,
      sampleCount: CMItemCount(buffer.frameLength), sampleTimingEntryCount: 1, sampleTimingArray: &timing, sampleSizeEntryCount: 0, sampleSizeArray: nil, sampleBufferOut: &made) == noErr,
      let made, CMSampleBufferSetDataBufferFromAudioBufferList(made, blockBufferAllocator: nil, blockBufferMemoryAllocator: nil, flags: 0, bufferList: buffer.audioBufferList) == noErr
    else { return nil }
    return made
  }
}

/// A recording of what is played, while it is played. The sound comes in from the speakers' side,
/// and a film's pictures are drawn 30 times a second on a queue of its own.
public final class Recording: @unchecked Sendable { // all that changes belongs to the queue
  private let queue = DispatchQueue(label: "org.omnibrains.chromesthesia.recording", qos: .userInitiated)
  private let file: TakeFile
  private let sampleRate: Double
  private let points: @Sendable () -> [ScanPoint]
  private var art: FilmArt?
  /// The newest frame of a video or the camera, not drawn yet. Kept apart from the queue: frames come faster
  /// than a busy device draws them, and only the last one counts.
  private let next = Mutex<Frame?>(nil)
  private var timer: (any DispatchSourceTimer)?
  /// When the first sound was heard, on the clock of `now`.
  private var began: Double?
  private var problem: (any Error)?
  private var isOver = false
  /// When each picture was drawn, in seconds from the first sound, for the checks.
  private var looks: [Double] = []
  var pace: (looks: [Double], refused: Int) { queue.sync { (looks, file.refused) } }

  public static var now: Double { AVAudioTime.seconds(forHostTime: mach_absolute_time()) }

  /// Sound alone without `art`.
  public init(to url: URL, sampleRate: Double, art: FilmArt? = nil, points: @escaping @Sendable () -> [ScanPoint] = { [] }) throws {
    self.sampleRate = sampleRate
    self.art = art
    self.points = points
    file = try TakeFile(url, sampleRate: sampleRate, size: art.map { ($0.width, $0.height) }, live: true)
    guard art != nil else { return }
    // Strict: the system puts off other clocks by up to 0.1 s, to wake up less often, and a film then has 20
    // pictures a second at uneven times.
    let timer = DispatchSource.makeTimerSource(flags: .strict, queue: queue)
    timer.schedule(deadline: .now(), repeating: 1 / Double(TakeFile.framesPerSecond), leeway: .milliseconds(2))
    timer.setEventHandler { [weak self] in self?.look(at: Self.now) }
    self.timer = timer
    timer.resume()
  }

  /// Another picture, in the same size.
  public func show(_ art: FilmArt) {
    next.withLock { $0 = nil }
    queue.async { self.art = art }
  }
  /// Other colours or another filter, for the points from now on and for the next frame of a video.
  public func show(_ filter: PictureFilter, _ style: PointStyle) {
    queue.async {
      self.art?.filter = filter
      self.art?.style = style
    }
  }
  /// The next frame of a video or the camera. Its middle fills the film.
  public func show(_ frame: Frame) { next.withLock { $0 = frame } }

  /// The next of the sound, and when it is heard. It waits for the file, so not for the audio thread.
  public func hear(_ buffer: AVAudioPCMBuffer, at time: Double) {
    queue.sync {
      guard !isOver, problem == nil else { return }
      do {
        let began = began ?? time
        if self.began == nil {
          // The film's first picture belongs to its first sound. Left to the clock it came as late as the clock did,
          // once 0.63 s while the encoders started, and a film shows nothing before its first picture.
          self.began = began
          look(at: began)
        }
        // Other headphones, and the speakers paused: silence, or the pictures would run ahead.
        let gap = Int((time - began) * sampleRate) - Int(file.samples)
        if gap > Int(sampleRate / 10), let silence = Self.silence(min(gap, Int(sampleRate) * 10), like: buffer) { try file.add(silence) }
        try file.add(buffer)
      } catch { problem = error }
    }
  }

  /// A picture of now, once there is sound.
  private func look(at time: Double) {
    guard !isOver, problem == nil, let last = art, let began, time >= began,
      looks.last.map({ time - began - $0 > 0.001 }) ?? true else { return } // two pictures at one time stop the encoder
    let frame = next.withLock { next in defer { next = nil }; return next }
    let art = frame.flatMap { FilmArt($0, like: last) } ?? last
    self.art = art
    looks.append(time - began)
    do { try file.add(points(), on: art, at: time - began) } catch { problem = error }
  }

  /// Seconds recorded so far, and what went wrong, if anything did.
  public var state: (seconds: Double, trouble: String?) { queue.sync { (Double(file.samples) / sampleRate, problem?.localizedDescription) } }

  /// The finished file. A recording with no sound in it is none.
  public func finish() async throws -> URL {
    let (nothing, problem, art) = queue.sync {
      isOver = true
      timer?.cancel()
      return (file.samples == 0, self.problem, self.art)
    }
    if nothing {
      file.discard()
      throw problem ?? RecordingProblem("Nothing was played, so nothing was recorded.")
    }
    if let art, problem == nil { try await file.needsPicture(points(), on: art) }
    // What was written before the trouble is kept when it can be.
    try await file.close()
    return file.url
  }

  private static func silence(_ frames: Int, like buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
    guard let made = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: AVAudioFrameCount(frames)), let sides = made.floatChannelData else { return nil }
    made.frameLength = made.frameCapacity
    for side in 0..<Int(made.format.channelCount) { sides[side].update(repeating: 0, count: frames) }
    return made
  }
}

extension Engine {
  /// Another engine set as this one is now, at its beginning: for an export while this one plays on.
  public func twin(formulas: [Axis: String]) -> Engine {
    let twin = Engine(sampleRate: sampleRate)
    twin.together(fresh: true) {
      for p in Parameter.all { for place in 0..<p.count { twin[p, place] = self[p, place] } }
      for (axis, text) in formulas { try? twin.setFormula(text, for: axis) }
    }
    return twin
  }

  /// Plays from the start into a file, as fast as the device can. `heard` says how far it is,
  /// 0 to 1, now and then. Only an engine nobody else plays; it needs its picture first.
  public func export(to url: URL, seconds: Int, art: FilmArt? = nil, heard: @Sendable (Double) -> Void = { _ in }) async throws {
    let perSecond = TakeFile.framesPerSecond, block = Int(sampleRate) / perSecond, blocks = seconds * perSecond
    let file = try TakeFile(url, sampleRate: sampleRate, size: art.map { ($0.width, $0.height) }, live: false)
    do {
      guard let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 2) else { throw RecordingProblem("This device can’t write the sound.") }
      setPlaying(true)
      // The encoder weaves both into one file and may refuse pictures until it has more sound, or
      // the other way round. So each gets what it takes, and is told at once when it has had its last:
      // waiting for more sound that never came, the encoder refused the last eleven pictures.
      var pictures: [(points: [ScanPoint], at: Double)] = [], sounds: [AVAudioPCMBuffer] = []
      var made = 0, asked = Recording.now
      while made < blocks || !pictures.isEmpty || !sounds.isEmpty {
        try Task.checkCancellation()
        if let art, let next = pictures.first, file.takesPictures {
          try file.add(next.points, on: art, at: next.at)
          pictures.removeFirst()
          if made == blocks, pictures.isEmpty { file.endPictures() }
        } else if let next = sounds.first, file.takesSound {
          try file.add(next)
          sounds.removeFirst()
          if made == blocks, sounds.isEmpty { file.endSound() }
        } else if made < blocks, sounds.isEmpty || (art != nil && pictures.isEmpty) {
          // One buffer each time: a film's encoder keeps what it is given for a while.
          guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(block)), let sides = buffer.floatChannelData else { throw RecordingProblem("There is not enough memory.") }
          buffer.frameLength = AVAudioFrameCount(block)
          if art != nil { pictures.append((points(), Double(made) / Double(perSecond))) }
          render(left: sides[0], right: sides[1], frames: block)
          if made == blocks - 1 { Self.fade(sides, block, over: Int(sampleRate * 0.03)) } // so that a held note's end doesn't click
          sounds.append(buffer)
          if made % perSecond == 0 { heard(Double(made) / Double(blocks)) }
          made += 1
        } else {
          // Not for ever: an encoder that gave up is never ready again.
          try file.check()
          if Recording.now - asked > 20 { throw RecordingProblem("The video could not be made: its encoder stopped answering.") }
          try await Task.sleep(for: .milliseconds(2))
          continue
        }
        asked = Recording.now
      }
      try await file.close()
    } catch {
      file.discard()
      throw error
    }
  }

  private static func fade(_ sides: UnsafePointer<UnsafeMutablePointer<Float>>, _ frames: Int, over wanted: Int) {
    let length = min(wanted, frames)
    for i in 0..<length {
      let gain = Float(length - 1 - i) / Float(length)
      for side in 0..<2 { sides[side][frames - length + i] *= gain }
    }
  }
}
