import AVFoundation
import Synchronization
import Testing
@testable import ChromaKit

private func place(_ name: String) -> URL { URL.temporaryDirectory.appending(path: "\(UUID().uuidString)-\(name)") }
/// An engine that plays nothing of its own.
private func silent() -> Engine {
  let engine = Engine(sampleRate: 48000)
  engine[.named("isSynthMatrixEnabled")] = 0
  engine[.named("volume")] = 1
  return engine
}
private func sound(_ url: URL) async throws -> [Float] {
  let film = AVURLAsset(url: url), reader = try AVAssetReader(asset: film)
  let output = AVAssetReaderTrackOutput(track: try #require(try await film.loadTracks(withMediaType: .audio).first), outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMIsFloatKey: true, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsNonInterleaved: false])
  reader.add(output)
  #expect(reader.startReading())
  var left: [Float] = []
  while let next = output.copyNextSampleBuffer() {
    guard let block = CMSampleBufferGetDataBuffer(next) else { continue }
    var both = [Float](repeating: 0, count: CMBlockBufferGetDataLength(block) / 4)
    both.withUnsafeMutableBytes { _ = CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: $0.count, destination: $0.baseAddress!) }
    left += stride(from: 0, to: both.count, by: 2).map { both[$0] }
  }
  return left
}
/// How loud 440 Hz is for 20 ms from a moment on.
private func tone(_ left: [Float], at seconds: Double) -> Double {
  let part = left.dropFirst(Int(seconds * 48000)).prefix(960)
  var (a, b) = (0.0, 0.0)
  for (k, x) in part.enumerated() { a += Double(x) * cos(2 * .pi * 440 * Double(k) / 48000); b += Double(x) * sin(2 * .pi * 440 * Double(k) / 48000) }
  return 2 * hypot(a, b) / 960
}
/// 0 for black.
private func light(_ pixels: Pixels) -> Double { Double(pixels.rgba.enumerated().reduce(0) { $0 + ($1.offset % 4 == 3 ? 0 : Int($1.element)) }) / Double(pixels.rgba.count * 3 / 4) }
private func light(_ url: URL, at seconds: Double) async throws -> Double {
  let look = AVAssetImageGenerator(asset: AVURLAsset(url: url))
  look.requestedTimeToleranceBefore = .zero
  look.requestedTimeToleranceAfter = .zero
  return light(try #require(Pixels(try await look.image(at: CMTime(seconds: seconds, preferredTimescale: 600)).image, filling: 2)))
}

/// A video goes round in a film as on the screen: its colours and its tone come at the same moment in every round, also
/// when the app was left in the middle of it, and where its loop begins again nothing clicks.
@Test(.timeLimit(.minutes(2))) func aVideoGoesRoundInAFilm() async throws {
  let url = try await videoWithATone(), plan = FilmPlan(width: 640, height: 320, seconds: 12, pictureRate: 1_500_000), whole = place("whole.mp4"), left = place("left.mp4")
  defer { for file in [url, whole, left] { try? FileManager.default.removeItem(at: file) } }
  let movie = try await Movie([url]), art = FilmArt(blackWidth: plan.width, height: plan.height)
  // It ends in the middle of a wave.
  let long = 2.4003
  await MainActor.run { movie.go(to: long); movie.loopEndsHere() }
  #expect(await movie.loop == 0...long)

  let gate = FilmGate(), wasLeft = Mutex(false)
  for (file, isLeft) in [(whole, false), (left, true)] {
    let engine = silent(), scene = try #require(await movie.scene(like: art, for: engine)), began = Recording.now
    let made = try await engine.film(to: file, plan, scene, gate: gate, progress: { progress in
      guard isLeft, progress.done > 0.4, wasLeft.withLock({ let was = $0; $0 = true; return !was }) else { return }
      gate.shut()
      Task { try await Task.sleep(for: .seconds(0.5)); gate.open() }
    })
    #expect(made == FilmResult(seconds: 12, isShort: false))
    let heard = try await sound(file), colours = stride(from: 1, to: 12, by: long).map { $0 }
    let starts = colours.map { due in stride(from: due - 0.3, to: due + 0.3, by: 0.001).first { tone(heard, at: $0) > 0.125 }.map { $0 + 0.01 - due } ?? .infinity }
    var dark: [Double] = [], bright: [Double] = []
    for due in colours { dark.append(try await light(file, at: due - 0.07)); bright.append(try await light(file, at: due + 0.07)) }
    // The largest step between two samples: 0.015 in the tone itself.
    let seams = stride(from: long, to: 11.9, by: long).map { seam in let from = Int((seam - 0.01) * 48000); return (from..<from + 960).map { abs(heard[$0 + 1] - heard[$0]) }.max() ?? 9 }
    print("a video in a film\(isLeft ? " that was left" : ""): \(Recording.now - began) s to make 12 s; its tone comes \(starts) s after its place, \(20 * log10(tone(heard, at: 1.5) / 0.25)) dB; light before \(dark) and after \(bright); steps at the seams \(seams)")
    #expect(colours.count == 5 && starts.allSatisfy { abs($0) < 0.005 }, "\(starts)")
    #expect(dark.allSatisfy { $0 < 12 } && bright.allSatisfy { $0 > 60 }, "dark \(dark), bright \(bright)")
    #expect(abs(20 * log10(tone(heard, at: 1.5) / 0.25)) < 1)
    #expect(seams.allSatisfy { $0 < 0.03 }, "\(seams)")
  }
  #expect(wasLeft.withLock { $0 })
}

/// The points read the frame that is drawn under them, and a muted video says nothing.
@Test(.timeLimit(.minutes(1))) func aVideosPointsReadWhatIsDrawn() async throws {
  let url = try await videoWithATone(), wav = place("muted.wav")
  defer { for file in [url, wav] { try? FileManager.default.removeItem(at: file) } }
  let movie = try await Movie([url]), art = FilmArt(blackWidth: 640, height: 320), engine = silent()
  let scene = try #require(await movie.scene(like: art, for: engine))
  var last = -1.0, changed: [Double] = []
  for k in 0..<120 {
    guard let pixels = try await scene.hear(from: Double(k) / 30, frames: 1600) else { continue }
    let now = light(pixels)
    if last >= 0, abs(now - last) > 40 { changed.append(Double(k) / 30) }
    last = now
  }
  #expect(changed.map { ($0 * 30).rounded() } == [30, 90], "its colours changed at \(changed) s")

  await MainActor.run { movie.isMuted = true }
  let muted = silent()
  try await muted.export(to: wav, seconds: 2, await movie.scene(like: art, for: muted))
  #expect(try await sound(wav).allSatisfy { abs($0) < 0.001 })
  await MainActor.run { movie.isMuted = false }
  let on = silent()
  try await on.export(to: wav, seconds: 2, await movie.scene(like: art, for: on))
  #expect(tone(try await sound(wav), at: 1.5) > 0.2)
}

/// What moves in a video plays in its film as on the screen: where nothing does, that switch leaves nothing to hear.
@Test(.timeLimit(.minutes(1))) func aFilmHearsWhatMoves() async throws {
  let url = try await videoWithATone(), movie = try await Movie([url]), art = FilmArt(blackWidth: 640, height: 320)
  defer { try? FileManager.default.removeItem(at: url) }
  // Its colours stand still after the first second.
  await MainActor.run { movie.isMuted = true; movie.go(to: 1.2); movie.loopStartsHere() }
  func loudest(onMotion: Bool) async throws -> Float {
    let wav = place("moves.wav"), engine = Engine(sampleRate: 48000)
    defer { try? FileManager.default.removeItem(at: wav) }
    engine.load(try #require(Patch.shipped.first))
    engine[.named("playOnMotion")] = onMotion ? 1 : 0
    try await engine.export(to: wav, seconds: 3, await movie.scene(like: art, for: engine))
    return try await sound(wav).map(abs).max() ?? 9
  }
  let with = try await loudest(onMotion: true), without = try await loudest(onMotion: false)
  print("a film of a video where nothing moves: \(with) at most on motion, \(without) without")
  #expect(with < 0.001 && without > 0.01)
}
