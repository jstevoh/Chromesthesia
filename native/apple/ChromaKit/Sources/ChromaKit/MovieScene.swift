import AVFoundation

/// A video as a film's scene: its frames and its own sound, read from the file as fast as the device can, round and
/// round in its loop. The film begins where the loop does. Nothing is played.
public actor MovieScene: FilmScene {
  private let clip: Movie.Clip, loop: ClosedRange<Double>, blank: FilmArt, shape: Double
  private let input: EngineInput?, rate: Double
  /// The engine has its sound sooner by what the master bus takes, so that it comes with its picture. What is due before
  /// the film begins is not heard.
  private let sooner: Double
  /// What the file needs while it is read. Only held.
  struct Kept: @unchecked Sendable { let what: AnyObject? }
  private let keeping: Kept
  /// What the points read, always onward.
  private let frames: FrameReader
  /// For a part that is drawn again, from further back.
  private let again: FrameReader
  private let sound: SoundReader?
  /// The frame the points read last, and the moment of the film it was asked for.
  private var shown: (frame: Frame, at: Double)?
  /// Which frame the engine has.
  private var given = -1
  /// Samples handed to the engine so far. It is told of them this long before they are due.
  private var written = 0
  private static var lead: Double { 0.25 }

  init(_ clip: Movie.Clip, _ loop: ClosedRange<Double>, like art: FilmArt, for engine: Engine, isHeard: Bool, keeping: Kept = Kept(what: nil)) {
    self.clip = clip
    self.keeping = keeping
    self.loop = loop
    blank = art
    shape = Double(art.width) / Double(art.height)
    rate = engine.sampleRate
    sooner = engine.busDelay
    frames = FrameReader(clip, loop)
    again = FrameReader(clip, loop)
    input = isHeard && !clip.sounds.isEmpty ? engine.input(sampleRate: rate) : nil
    sound = input.map { _ in SoundReader(clip, loop, rate: engine.sampleRate) }
    if let input { engine.plug(input) }
  }

  /// When it throws, it may be asked for the same moment once more.
  public func hear(from seconds: Double, frames count: Int) async throws -> Pixels? {
    let frame = try await frames.frame(at: seconds)
    try await say(until: seconds + Double(count) / rate + Self.lead, now: seconds)
    shown = (frame, seconds)
    guard frames.count != given else { return nil }
    guard let pixels = Pixels(frame, filling: shape) else { throw LiveTrouble("A frame of the video could not be read.") }
    given = frames.count
    return pixels
  }

  public func art(at seconds: Double) async throws -> FilmArt {
    let frame: Frame
    if let shown, shown.at == seconds { frame = shown.frame } else { frame = try await again.frame(at: seconds) }
    guard let art = FilmArt(frame, like: blank) else { throw LiveTrouble("A frame of the video could not be drawn.") }
    return art
  }

  private func say(until end: Double, now: Double) async throws {
    guard let input else { return }
    let to = Int((end * rate).rounded(.up))
    while written < to {
      // In small pieces: of one as long as its lead, as the first would be, the engine expects the next too late.
      let next = min(to, written + 1024)
      guard let part = try await sound?.read(written..<next) else { return }
      input.write(left: part.left, right: part.right, frames: next - written, ahead: Double(next) / rate - now - sooner, isFresh: written == 0)
      written = next
    }
  }
}

/// Reads one kind of track over a part of the file. The system takes the decoder away from an app out of sight; the
/// reader is then thrown away, and the next call begins a new one.
private final class TrackReader: @unchecked Sendable { // its actor's alone
  let reader: AVAssetReader, output: AVAssetReaderTrackOutput

  init(_ asset: AVAsset, _ track: AVAssetTrack, _ settings: [String: Any], from: Double, to: Double) throws {
    reader = try AVAssetReader(asset: asset)
    output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else { throw LiveTrouble("That video could not be read.") }
    reader.add(output)
    reader.timeRange = CMTimeRange(start: CMTime(seconds: from, preferredTimescale: 90000), end: CMTime(seconds: to, preferredTimescale: 90000))
    guard reader.startReading() else { throw reader.error ?? LiveTrouble("That video could not be read.") }
  }
  /// Nil at the end.
  func next() throws -> CMSampleBuffer? {
    if let sample = output.copyNextSampleBuffer() { return sample }
    if reader.status == .failed || reader.status == .cancelled { throw reader.error ?? LiveTrouble("That video could not be read.") }
    return nil
  }
}

/// The frame that shows at a moment of the film.
private final class FrameReader: @unchecked Sendable { // its actor's alone
  private let clip: Movie.Clip, loop: ClosedRange<Double>
  private var file: TrackReader?, round = -1, last = 0.0
  private var now: CVPixelBuffer?, coming: (buffer: CVPixelBuffer, at: Double)?
  /// How many frames have shown, to tell a new one by.
  private(set) var count = 0

  init(_ clip: Movie.Clip, _ loop: ClosedRange<Double>) { self.clip = clip; self.loop = loop }

  func frame(at seconds: Double) async throws -> Frame {
    let long = loop.upperBound - loop.lowerBound, round = Int((seconds / long + 1e-9).rounded(.down)), place = loop.lowerBound + max(0, seconds - Double(round) * long)
    do {
      if file == nil || round != self.round || seconds < last { try await open(at: place) }
      (self.round, last) = (round, seconds)
      // A film's picture may fall a hair before the frame of the same moment.
      while let next = coming, next.at <= place + 0.002 || now == nil {
        now = next.buffer
        count += 1
        coming = try read()
      }
    } catch {
      file = nil
      throw error
    }
    guard let now else { throw LiveTrouble("That video has no picture there.") }
    return Frame(now, turn: clip.turn)
  }

  /// From a little earlier, so that the frame that shows already is among them.
  private func open(at place: Double) async throws {
    guard let track = try await clip.asset.loadTracks(withMediaType: .video).first else { throw LiveTrouble("That video could not be read.") }
    now = nil
    file = try TrackReader(clip.asset, track, Movie.plainColours, from: max(0, place - 0.25), to: loop.upperBound)
    coming = try read()
  }
  private func read() throws -> (CVPixelBuffer, Double)? {
    while let sample = try file?.next() {
      if let buffer = CMSampleBufferGetImageBuffer(sample) { return (buffer, CMSampleBufferGetPresentationTimeStamp(sample).seconds) }
    }
    return nil
  }
}

/// The video's sound at the engine's rate. Its ends are rounded off for 3 ms, so that the loop's seam doesn't click.
private final class SoundReader: @unchecked Sendable { // its actor's alone
  private let clip: Movie.Clip, loop: ClosedRange<Double>, rate: Double
  private var file: TrackReader?, round = -1, next = 0
  /// What was read and not asked for yet, from this sample of the round on.
  private var left: [Float] = [], right: [Float] = [], from = 0, isAtEnd = false

  init(_ clip: Movie.Clip, _ loop: ClosedRange<Double>, rate: Double) { self.clip = clip; self.loop = loop; self.rate = rate }

  private func start(of round: Int) -> Int { Int((Double(round) * (loop.upperBound - loop.lowerBound) * rate).rounded()) }

  /// Samples of the film, onward.
  func read(_ range: Range<Int>) async throws -> (left: [Float], right: [Float]) {
    var a = [Float](repeating: 0, count: range.count), b = a, at = range.lowerBound
    while at < range.upperBound {
      var round = Int(Double(at) / rate / (loop.upperBound - loop.lowerBound))
      while start(of: round + 1) <= at { round += 1 }
      while start(of: round) > at { round -= 1 }
      let begins = start(of: round), long = start(of: round + 1) - begins, to = min(range.upperBound, begins + long)
      do {
        if file == nil || round != self.round || at != next { try await open(round, at: at - begins) }
        try fill(until: to - begins)
      } catch {
        file = nil
        throw error
      }
      for k in at..<to {
        let place = k - begins, held = place - from
        guard held >= 0, held < left.count else { continue } // the sound begins later than the picture, or ends sooner
        let edge = Double(min(place, long - 1 - place)) / (0.003 * rate), gain = edge >= 1 ? 1 : Float(0.5 - 0.5 * cos(.pi * edge))
        a[k - range.lowerBound] = left[held] * gain
        b[k - range.lowerBound] = right[held] * gain
      }
      let gone = min(left.count, max(0, to - begins - from))
      left.removeFirst(gone)
      right.removeFirst(gone)
      from += gone
      at = to
      next = to
    }
    return (a, b)
  }

  private func open(_ round: Int, at place: Int) async throws {
    // The same track as `Movie` plays: the first that is on.
    guard let id = clip.sounds.first, let track = try await clip.asset.loadTrack(withTrackID: id) else { throw LiveTrouble("The video’s sound could not be read.") }
    file = try TrackReader(clip.asset, track, [
      AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVLinearPCMIsFloatKey: true, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
    ], from: loop.lowerBound + Double(place) / rate, to: loop.upperBound)
    (left, right, from, isAtEnd) = ([], [], place, false)
    self.round = round
  }
  /// Reads on until it has the sound before this sample of the round, or there is no more.
  private func fill(until end: Int) throws {
    while !isAtEnd, from + left.count < end {
      guard let sample = try file?.next() else { isAtEnd = true; return }
      let count = CMSampleBufferGetNumSamples(sample), starts = Int(((CMSampleBufferGetPresentationTimeStamp(sample).seconds - loop.lowerBound) * rate).rounded())
      guard count > 0 else { continue }
      var a = [Float](repeating: 0, count: count), b = a
      try sample.withAudioBufferList { list, _ in a.withUnsafeMutableBufferPointer { a in b.withUnsafeMutableBufferPointer { b in VideoSound.read(list, count, a, b) } } }
      // A hole in the sound is silence; what is there already is not taken twice.
      let hole = starts - (from + left.count)
      if hole > 1 { // one is rounding
        left += [Float](repeating: 0, count: hole)
        right += [Float](repeating: 0, count: hole)
      }
      let known = hole < -1 ? min(count, -hole) : 0
      left += a[known...]
      right += b[known...]
    }
  }
}
