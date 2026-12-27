import AVFoundation
import Synchronization
import Testing
@testable import ChromaKit

/// A 3 s video with sound: black and silent for a second, then four colours and a tone of 440 Hz on the left and 660 on the right.
func videoWithATone() async throws -> URL {
  let url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mp4"), rate = 44100.0
  let writer = try AVAssetWriter(url: url, fileType: .mp4), (pictures, adaptor) = TakeFile.pictures(320, 180, rate: 500_000, live: false)
  let sound = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: rate, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 256_000])
  for input in [pictures, sound] { writer.add(input) }
  try #require(writer.startWriting())
  writer.startSession(atSourceTime: .zero)
  let format = try #require(AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2))
  let black = FilmArt(blackWidth: 320, height: 180), colours = try #require(FilmArt(quarters(), width: 320, height: 180))
  var trails = PointArt()
  // Whichever the encoder takes: it may refuse pictures until it has more sound, or the other way round.
  var shown = 0, heard = 0
  while shown < 90 || heard < 90 {
    if shown < 90, pictures.isReadyForMoreMediaData {
      var made: CVPixelBuffer?
      CVPixelBufferPoolCreatePixelBuffer(nil, try #require(adaptor.pixelBufferPool), &made)
      let picture = try #require(made)
      (shown < 30 ? black : colours).draw([], at: 0, trails: &trails, into: picture)
      try #require(adaptor.append(picture, withPresentationTime: CMTime(value: CMTimeValue(shown), timescale: 30)))
      shown += 1
      if shown == 90 { pictures.markAsFinished() }
    } else if heard < 90, sound.isReadyForMoreMediaData {
      let piece = try #require(AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1470)), sides = try #require(piece.floatChannelData)
      piece.frameLength = 1470
      for k in 0..<1470 { let t = Double(heard * 1470 + k) / rate; for (side, hertz) in [440.0, 660].enumerated() { sides[side][k] = t < 1 ? 0 : Float(0.25 * sin(2 * .pi * hertz * t)) } }
      try #require(sound.append(try #require(TakeFile.packed(piece, at: Int64(heard * 1470)))))
      heard += 1
      if heard == 90 { sound.markAsFinished() }
    } else {
      try #require(writer.status == .writing, "\(String(describing: writer.error))")
      try await Task.sleep(for: .milliseconds(2))
    }
  }
  await writer.finishWriting()
  try #require(writer.status == .completed, "\(String(describing: writer.error))")
  return url
}

/// Takes the engine's sound as speakers do, by the clock, and keeps it.
private final class Speakers: @unchecked Sendable { // everything is the queue's own
  private let queue = DispatchQueue(label: "speakers", qos: .userInteractive), engine: Engine
  private var timer: (any DispatchSourceTimer)?, sides: [[Float]] = [[], []], began = 0.0

  init(_ engine: Engine) {
    self.engine = engine
    let timer = DispatchSource.makeTimerSource(flags: .strict, queue: queue)
    began = CACurrentMediaTime()
    timer.schedule(deadline: .now(), repeating: .milliseconds(5), leeway: .milliseconds(1))
    timer.setEventHandler { [weak self] in self?.pull() }
    self.timer = timer
    timer.resume()
  }
  private func pull() {
    let frames = Int((CACurrentMediaTime() - began) * 48000) - sides[0].count
    guard frames > 0 else { return }
    var left = [Float](repeating: 0, count: frames), right = left
    engine.render(left: &left, right: &right, frames: frames)
    sides[0] += left
    sides[1] += right
  }
  var now: Double { Double(queue.sync { sides[0].count }) / 48000 }
  func stop() { queue.sync { timer?.cancel() } }
  /// How loud a pitch is on one side for `seconds` from a moment on.
  func level(_ hertz: Double, _ side: Int, at from: Double, for seconds: Double = 0.02) -> Double {
    let part = queue.sync { Array(sides[side].dropFirst(Int(from * 48000)).prefix(Int(seconds * 48000))) }
    var (a, b) = (0.0, 0.0)
    for (k, x) in part.enumerated() { a += Double(x) * cos(2 * .pi * hertz * Double(k) / 48000); b += Double(x) * sin(2 * .pi * hertz * Double(k) / 48000) }
    return 2 * hypot(a, b) / Double(max(1, part.count))
  }
  /// The first moment after `from` at which the tone is there.
  func tone(after from: Double) -> Double? { stride(from: from, to: now - 0.02, by: 0.005).first { level(440, 0, at: $0) > 0.06 } }
  /// When the clock of `CACurrentMediaTime` was at a moment of the sound.
  func clock(_ at: Double) -> Double { began + at }
}

/// A look at a playing video: where it was at a moment of the clock.
typealias Sighting = (clock: Double, place: Double)
/// When a video came to `mark`, by its own pace. Two looks may be far apart, as a busy Mac pauses the one who looks: the
/// video came by between them if it went no faster than the clock. If it did, it jumped over the mark.
func passages(of mark: Double, in looks: [Sighting]) -> [Double] {
  zip(looks, looks.dropFirst()).compactMap { a, b in
    guard a.place < mark, b.place >= mark, b.place < mark + 0.2 || b.place - a.place < b.clock - a.clock + 0.05 else { return nil }
    return b.clock - (b.place - mark)
  }
}

@Test func aPauseOfTheMacHidesNoPassage() {
  // A 3 s loop for 8 s, looked at each 4 ms, but not for 0.3 s around its second time at 1 s.
  let looks: [Sighting] = (0..<2000).map { k in (100 + Double(k) * 0.004, (Double(k) * 0.004).truncatingRemainder(dividingBy: 3)) }
  func times(_ looks: [Sighting]) -> [Double] { passages(of: 1, in: looks).map { ($0 * 100).rounded() / 100 } }
  #expect(times(looks) == [101, 104, 107])
  #expect(times(looks.filter { !(103.95..<104.25).contains($0.clock) }) == [101, 104, 107])
  // From 0.5 s it jumps to 1.5 s, which is no passage, and the next is a second sooner.
  #expect(times(looks.map { ($0.clock, ($0.clock - 100 + ($0.clock < 103.5 ? 0 : 1)).truncatingRemainder(dividingBy: 3)) }) == [101, 106])
}

/// Its own sound comes out of the engine, at its place, and does what the switches say.
@Test(.timeLimit(.minutes(1))) @MainActor func aVideosSoundGoesThroughTheEngine() async throws {
  let began = ContinuousClock.now, url = try await videoWithATone()
  func say(_ what: String) { print("a video's sound, \((ContinuousClock.now - began) / .seconds(1)) s in: \(what)") }
  say("the video is made")
  defer { try? FileManager.default.removeItem(at: url) }
  let engine = Engine(sampleRate: 48000)
  engine[.named("isSynthMatrixEnabled")] = 0
  engine[.named("volume")] = 1
  let movie = try await Movie([url])
  #expect(movie.hasSound)
  movie.sounds(through: engine)
  movie.start(filling: 16.0 / 9) { engine.setPicture($0) }
  defer { movie.end() }
  engine.setPlaying(true)
  let speakers = Speakers(engine)
  defer { speakers.stop() }
  movie.follow(playing: true, seen: true)

  say("it is told to play")

  // Where the video was, by the clock, over two rounds and a half from when it moves: the player says that it plays
  // a good while sooner on GitHub's Macs.
  var places: [Sighting] = []
  while places.last.map({ $0.clock - places[0].clock < 8 }) ?? true {
    if movie.player.rate > 0, !places.isEmpty || movie.place > 0 { places.append((CACurrentMediaTime(), movie.place)) }
    try await Task.sleep(for: .milliseconds(4))
    try #require(speakers.now < 25, "in 25 s the video played \(places.count) looks long; \(movie.pieces)")
  }
  say("it has played")
  let pieces = movie.pieces
  print("a video's sound came in \(pieces.count) pieces of at most \(pieces.longest), \(pieces.leastAhead) to \(pieces.mostAhead) s ahead, with \(pieces.jumps) jumps")

  // Each time the picture came to 1 s, the tone began.
  let starts = passages(of: 1, in: places), longest = zip(places, places.dropFirst()).map { $1.clock - $0.clock }.max() ?? 0
  print("a video was looked at \(places.count) times, at most \(longest) s apart, and came to 1 s at \(starts.map { $0 - places[0].clock }) s")
  #expect(starts.count >= 2, "the picture came to 1 s \(starts.count) times")
  let around = zip(starts, starts.dropFirst()).map { $1 - $0 - movie.length }
  print("seconds a round takes longer than its video: \(around)")
  #expect(around.allSatisfy { abs($0) < 0.1 }, "\(around)")
  let first = speakers.clock(0)
  let late = starts.map { start in speakers.tone(after: max(0, start - first - 0.5)).map { $0 - (start - first) } ?? .infinity }
  print("seconds a video's sound is behind its picture: \(late)")
  #expect(late.allSatisfy { abs($0) < 0.08 }, "\(late)")
  if let start = starts.first {
    // As loud as it is, each side its own, and silent before.
    let at = start - first + 0.6
    let (left, right, across) = (speakers.level(440, 0, at: at, for: 0.2), speakers.level(660, 1, at: at, for: 0.2), speakers.level(440, 1, at: at, for: 0.2))
    #expect(abs(20 * log10(left / 0.25)) < 1 && abs(20 * log10(right / 0.25)) < 1 && across < 0.01, "left \(left), right \(right), across \(across)")
    #expect(speakers.level(440, 0, at: start - first - 0.5, for: 0.2) < 0.001)
  }

  // Muted, and on again.
  func inTheTone() async throws { while !(1.2..<1.6).contains(movie.place) { try await Task.sleep(for: .milliseconds(5)) } }
  try await inTheTone()
  movie.isMuted = true
  try await Task.sleep(for: .seconds(0.6))
  #expect(speakers.level(440, 0, at: speakers.now - 0.25, for: 0.2) < 0.001, "it sounds though it is muted")
  movie.isMuted = false
  try await Task.sleep(for: .seconds(0.4))
  #expect(speakers.level(440, 0, at: speakers.now - 0.25, for: 0.2) > 0.2, "it stays silent")

  // Gone with its video.
  try await inTheTone()
  movie.end()
  try await Task.sleep(for: .seconds(0.5))
  #expect(speakers.level(440, 0, at: speakers.now - 0.25, for: 0.2) < 0.001, "it goes on after its video ended")
}
