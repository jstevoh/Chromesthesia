import AVFoundation
import Testing
@testable import ChromaKit

private func place(_ name: String) -> URL { URL.temporaryDirectory.appending(path: "\(UUID().uuidString)-\(name)") }

private func firstLight(_ patch: Patch = Patch.shipped[0]) throws -> Engine {
  let engine = Engine(sampleRate: 48000)
  engine.load(patch)
  engine.setPicture(try #require(Pixels(quarters(blueGreen: 0.5), filling: 2)))
  return engine
}

/// A file's samples, left and right.
private func read(_ url: URL) throws -> [[Float]] {
  let file = try AVAudioFile(forReading: url)
  let buffer = try #require(AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)))
  try file.read(into: buffer)
  return (0..<2).map { Array(UnsafeBufferPointer(start: buffer.floatChannelData![$0], count: Int(buffer.frameLength))) }
}
private func loudness(_ samples: some Collection<Float>) -> Double { 10 * log10(samples.reduce(0.0) { $0 + Double($1 * $1) } / Double(samples.count) + 1e-20) }

@Test(.timeLimit(.minutes(1))) func exportsTheSoundAsItIs() async throws {
  let url = place("sound.wav")
  defer { try? FileManager.default.removeItem(at: url) }
  try await firstLight().export(to: url, seconds: 3)

  let format = try AVAudioFile(forReading: url).fileFormat
  #expect(format.settings[AVLinearPCMBitDepthKey] as? Int == 24)
  #expect(format.sampleRate == 48000)
  let written = try read(url)
  #expect(written[0].count == 3 * 48000)

  let engine = try firstLight()
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 1600), right = left, played: [[Float]] = [[], []]
  for _ in 0..<90 {
    engine.render(left: &left, right: &right, frames: 1600)
    played[0] += left
    played[1] += right
  }
  #expect(loudness(played[0]) > -50)
  let kept = 3 * 48000 - 1440 // the last 30 ms fade out
  for side in 0..<2 {
    let most = zip(written[side].prefix(kept), played[side]).reduce(Float(0)) { max($0, abs($1.0 - $1.1)) }
    #expect(most <= 1 / Float(1 << 23), "at most a step of 24 bits")
    #expect(abs(written[side].last!) < 1e-6)
  }
}

@Test(.timeLimit(.minutes(1))) func anExportPlaysTheControlsAsTheyAre() throws {
  let engine = try firstLight()
  for (key, value) in [("volume", 0.37), ("cutoffMod", 1234), ("scanSpeed", 2.5)] { engine[.named(key)] = value }
  let twin = engine.twin(formulas: [.x: "0.5", .y: "0.25"])
  for p in Parameter.all { for place in 0..<p.count { #expect(twin[p, place] == engine[p, place], "\(p.key) \(place)") } }
  twin.setPicture(try #require(Pixels(quarters(), filling: 2)))
  twin.setPlaying(true)
  var left = [Float](repeating: 0, count: 4800), right = left
  twin.render(left: &left, right: &right, frames: 4800)
  #expect(twin.points().allSatisfy { abs($0.y - 0.25) < 0.3 })
}

@Test(.timeLimit(.minutes(1))) func drawsThePointsWhereTheyAre() throws {
  var art = try #require(FilmArt(quarters(), width: 804, height: 403))
  art.style.lines = false // it would run through the middle of both
  #expect(art.width == 804 && art.height == 402)
  var made: CVPixelBuffer?
  CVPixelBufferCreate(nil, art.width, art.height, kCVPixelFormatType_32BGRA, nil, &made)
  let buffer = try #require(made)
  var trails = PointArt()
  art.draw([ScanPoint(id: 0, x: 0.25, y: 0.75, hertz: 440), ScanPoint(id: 1, x: 0.75, y: 0.25, hertz: nil)], at: 0, trails: &trails, into: buffer)
  CVPixelBufferLockBaseAddress(buffer, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
  let base = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self), stride = CVPixelBufferGetBytesPerRow(buffer)
  func at(_ x: Int, _ y: Int) -> [UInt8] { (0..<3).map { base[y * stride + x * 4 + 2 - $0] } }
  #expect(at(20, 20) == [255, 0, 0])
  #expect(at(780, 20) == [0, 255, 0])
  #expect(at(20, 380) == [0, 0, 255])
  #expect(at(201, 301) == [255, 255, 255], "the point that sounds, on the blue quarter")
  #expect(at(603, 100) == [0, 255, 0], "a quiet point is a ring: its middle shows the picture")
  let ring = at(607, 100)
  #expect(ring[0] > 90 && ring[1] == 255)
  // Its note, "A4", in white on a dark plate to its right, where the web has it.
  var plate: [[UInt8]] = []
  for y in 292..<310 { for x in 214..<236 { plate.append(at(x, y)) } }
  #expect(plate.contains { $0.allSatisfy { $0 > 200 } } && plate.contains { $0.allSatisfy { $0 < 90 } })
}

@Test(.timeLimit(.minutes(1))) func exportsAFilmWithItsSound() async throws {
  let url = place("film.mp4"), alone = place("alone.wav")
  defer { for file in [url, alone] { try? FileManager.default.removeItem(at: file) } }
  let art = try #require(FilmArt(quarters(blueGreen: 0.5), width: 640, height: 320))
  let began = Date()
  try await firstLight().export(to: url, seconds: 4, art: art)
  print("a film of 4 s took \(Date().timeIntervalSince(began)) s")
  try await firstLight().export(to: alone, seconds: 4)

  let film = AVURLAsset(url: url)
  #expect(abs(try await film.load(.duration).seconds - 4) < 0.05)
  let pictures = try #require(try await film.loadTracks(withMediaType: .video).first)
  #expect(try await pictures.load(.naturalSize) == CGSize(width: 640, height: 320))
  #expect(abs(try await pictures.load(.nominalFrameRate) - 30) < 0.5)
  // The colours come back, and the points move.
  let look = AVAssetImageGenerator(asset: film)
  look.requestedTimeToleranceBefore = .zero
  look.requestedTimeToleranceAfter = .zero
  let shown = try #require(Pixels(try await look.image(at: CMTime(seconds: 2, preferredTimescale: 600)).image, filling: 2))
  let later = try #require(Pixels(try await look.image(at: CMTime(seconds: 3, preferredTimescale: 600)).image, filling: 2))
  let source = try #require(Pixels(quarters(blueGreen: 0.5), filling: 2))
  func far(_ a: Pixels, _ b: Pixels) -> Int { zip(a.rgba, b.rgba).filter { abs(Int($0) - Int($1)) > 40 }.count }
  #expect(far(shown, source) < source.rgba.count / 5, "the picture is another")
  #expect(far(shown, later) > 200, "the points stand still")
  // The same sound, give or take what AAC takes away.
  let inFilm = try read(url)[0], sound = try read(alone)[0]
  let difference = loudness(inFilm.dropFirst(48000).prefix(96000)) - loudness(sound.dropFirst(48000).prefix(96000))
  #expect(abs(difference) < 0.5, "\(difference) dB")
}

@Test(.timeLimit(.minutes(1))) func aCancelledExportLeavesNothing() async throws {
  let url = place("never.wav"), engine = try firstLight()
  let task = Task { try await engine.export(to: url, seconds: 300) }
  try await Task.sleep(for: .milliseconds(100))
  task.cancel()
  await #expect(throws: CancellationError.self) { try await task.value }
  #expect(!FileManager.default.fileExists(atPath: url.path))
}

/// A second of sound as the speakers' side hands it over, in blocks of a tenth.
private func tenth(_ value: Float) throws -> AVAudioPCMBuffer {
  let buffer = try #require(AVAudioPCMBuffer(pcmFormat: AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!, frameCapacity: 4800))
  buffer.frameLength = 4800
  for side in 0..<2 { buffer.floatChannelData![side].update(repeating: value, count: 4800) }
  return buffer
}

@Test(.timeLimit(.minutes(1))) func aPauseInTheSoundKeepsItsTime() async throws {
  let url = place("pause.wav")
  defer { try? FileManager.default.removeItem(at: url) }
  let recording = try Recording(to: url, sampleRate: 48000)
  for n in 0..<5 { recording.hear(try tenth(0.5), at: 100 + Double(n) / 10) }
  for n in 0..<5 { recording.hear(try tenth(0.25), at: 101 + Double(n) / 10) } // the speakers changed: half a second without
  #expect(abs(recording.state.seconds - 1.5) < 0.001)
  let made = try read(try await recording.finish())[0]
  #expect(made.count == 72000)
  #expect(made[23999] == 0.5 && made[24001] == 0 && made[47999] == 0 && made[48001] == 0.25)
}

@Test(.timeLimit(.minutes(1))) func recordsAFilmWhileItPlays() async throws {
  let url = place("live.mp4")
  defer { try? FileManager.default.removeItem(at: url) }
  let art = try #require(FilmArt(quarters(), width: 320, height: 160))
  let recording = try Recording(to: url, sampleRate: 48000, art: art) { [ScanPoint(id: 0, x: 0.5, y: 0.5, hertz: 440)] }
  let began = Recording.now
  for n in 0..<20 {
    recording.hear(try tenth(0.1), at: began + Double(n) / 10)
    try await Task.sleep(for: .seconds(max(0, began + Double(n + 1) / 10 - Recording.now)))
  }
  let film = AVURLAsset(url: try await recording.finish())
  #expect(abs(try await film.load(.duration).seconds - 2) < 0.1)
  #expect(try await film.loadTracks(withMediaType: .audio).count == 1)
  let pictures = try #require(try await film.loadTracks(withMediaType: .video).first), rate = try await pictures.load(.nominalFrameRate)
  // 30, on a Mac that is not busy. When it is fewer: was no picture drawn, or did the encoder not take it?
  let pace = recording.pace, gaps = zip(pace.looks.dropFirst(), pace.looks).map { Int(($0 - $1) * 1000) }
  #expect(rate > 15, "\(rate) pictures a second: \(pace.looks.count) drawn, first at \(pace.looks.first ?? -1) s, ms between them \(gaps); the encoder refused \(pace.refused)")
  #expect(await moments([0, 1, 1.95], of: url) == [0, 1, 1.95])
}

/// Which of these moments of a film have a picture. A player shows nothing at the others.
private func moments(_ asked: [Double], of film: URL) async -> [Double] {
  var shown: [Double] = []
  for at in asked {
    let look = AVAssetImageGenerator(asset: AVURLAsset(url: film)) // one each time: it may not be shared between threads
    look.requestedTimeToleranceBefore = .zero
    look.requestedTimeToleranceAfter = .zero
    if (try? await look.image(at: CMTime(seconds: at, preferredTimescale: 600))) != nil { shown.append(at) }
  }
  return shown
}

/// A busy device's encoder takes its first picture late, and none of the last ones.
@Test(.timeLimit(.minutes(1))) func aFilmHasAPictureFromStartToEnd() async throws {
  let url = place("behind.mp4"), art = try #require(FilmArt(quarters(), width: 320, height: 160))
  defer { try? FileManager.default.removeItem(at: url) }
  let file = try TakeFile(url, sampleRate: 48000, size: (320, 160), live: true)
  // Half a second at most each time: an encoder may wait for pictures before it takes more sound.
  func soon(_ isSo: () -> Bool) async throws { for _ in 0..<250 where !isSo() { try await Task.sleep(for: .milliseconds(2)) } }
  for tenths in 0..<30 {
    try await soon { file.takesSound }
    try file.add(try tenth(0.1))
    guard (5...10).contains(tenths) else { continue }
    try await soon { file.takesPictures }
    try file.add([], on: art, at: Double(tenths) / 10)
  }
  #expect(file.refused == 0)
  try await file.close()
  let asked = [0, 0.1, 0.4, 0.5, 1, 1.5, 2.5, 2.95], shown = await moments(asked, of: url)
  #expect(shown == asked, "pictures only at \(shown) s")
}

/// Stopped before the encoder took any picture.
@Test(.timeLimit(.minutes(1))) func theShortestFilmHasAPicture() async throws {
  let url = place("short.mp4"), art = try #require(FilmArt(quarters(), width: 320, height: 160))
  defer { try? FileManager.default.removeItem(at: url) }
  let file = try TakeFile(url, sampleRate: 48000, size: (320, 160), live: true)
  try file.add(try tenth(0.1))
  try await file.needsPicture([], on: art)
  try await file.close()
  #expect(await moments([0, 0.05, 0.09], of: url) == [0, 0.05, 0.09])
}

/// A busy device: the first sound reaches the recording 0.6 s after it was heard.
@Test(.timeLimit(.minutes(1))) func aFilmBeginsWithAPicture() async throws {
  let url = place("begins.mp4")
  defer { try? FileManager.default.removeItem(at: url) }
  let recording = try Recording(to: url, sampleRate: 48000, art: try #require(FilmArt(quarters(), width: 320, height: 160)))
  let began = Recording.now - 0.6
  for n in 0..<10 { recording.hear(try tenth(0.1), at: began + Double(n) / 10) }
  try await Task.sleep(for: .seconds(0.4))
  let film = AVURLAsset(url: try await recording.finish()), looks = recording.pace.looks
  #expect(looks.first == 0, "the first picture was drawn at \(looks.first ?? -1) s")
  let look = AVAssetImageGenerator(asset: film)
  look.requestedTimeToleranceBefore = .zero
  look.requestedTimeToleranceAfter = .zero
  for seconds in [0, 0.3] { _ = try await look.image(at: CMTime(seconds: seconds, preferredTimescale: 600)) }
}

@Test(.timeLimit(.minutes(1))) func nothingPlayedIsNoRecording() async throws {
  let url = place("nothing.wav"), recording = try Recording(to: url, sampleRate: 48000)
  await #expect(throws: RecordingProblem.self) { try await recording.finish() }
  #expect(!FileManager.default.fileExists(atPath: url.path))
}
