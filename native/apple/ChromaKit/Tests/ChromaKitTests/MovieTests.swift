import AVFoundation
import Testing
@testable import ChromaKit

private typealias RGB = (r: UInt8, g: UInt8, b: UInt8)
private let red: RGB = (220, 30, 30), green: RGB = (30, 200, 40), blue: RGB = (30, 40, 210), white: RGB = (230, 230, 230)

/// A frame with a colour in each quarter, from the top left as one reads.
private func frame(_ quarters: [RGB], width: Int = 640, height: Int = 360) throws -> CVPixelBuffer {
  var made: CVPixelBuffer?
  CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &made)
  let buffer = try #require(made)
  CVPixelBufferLockBaseAddress(buffer, [])
  defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
  let row = CVPixelBufferGetBytesPerRow(buffer), bytes = try #require(CVPixelBufferGetBaseAddress(buffer)).assumingMemoryBound(to: UInt8.self)
  for y in 0..<height { for x in 0..<width {
    let c = quarters[(y < height / 2 ? 0 : 2) + (x < width / 2 ? 0 : 1)], at = y * row + x * 4
    (bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]) = (c.b, c.g, c.r, 255)
  } }
  return buffer
}

/// A 2 s video, 30 frames a second: `first` for a second, then `second`.
private func video(_ first: [RGB], _ second: [RGB], turn: CGAffineTransform = .identity) async throws -> URL {
  let url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mov")
  let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
  let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 640, AVVideoHeightKey: 360,
    AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
  ])
  input.transform = turn
  let feed = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input)
  writer.add(input)
  #expect(writer.startWriting())
  writer.startSession(atSourceTime: .zero)
  let (a, b) = (try frame(first), try frame(second))
  for n in 0..<60 {
    while !input.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(5)) }
    #expect(feed.append(n < 30 ? a : b, withPresentationTime: CMTime(value: CMTimeValue(n), timescale: 30)))
  }
  input.markAsFinished()
  await writer.finishWriting()
  #expect(writer.status == .completed)
  return url
}

/// The furthest that two readings are apart in any colour, away from where two colours meet.
private func apart(_ a: Pixels, _ b: Pixels) -> Int {
  var most = 0
  for y in 0..<a.height where abs(y - a.height / 2) > 4 { for x in 0..<a.width where abs(x - a.width / 2) > 4 {
    for c in 0..<3 { let at = (y * a.width + x) * 4 + c; most = max(most, abs(Int(a.rgba[at]) - Int(b.rgba[at]))) }
  } }
  return most
}

/// What a movie hands over, and where it was then.
@MainActor private final class Heard {
  var pixels: [(Pixels, at: Double)] = []
  /// Notes each frame, and where the movie is once the main thread knows of it.
  func listen(to movie: Movie, filling shape: Double) {
    movie.start(filling: shape) { pixels in Task { @MainActor in self.pixels.append((pixels, at: movie.place)) } }
  }
  func wait(_ seconds: Double = 10, until done: (Heard) -> Bool) async throws {
    let end = ContinuousClock.now + .seconds(seconds)
    while !done(self) { try #require(ContinuousClock.now < end, "waited in vain; \(pixels.count) frames came"); try await Task.sleep(for: .milliseconds(5)) }
  }
}
private func topLeft(_ p: Pixels) -> RGB { let at = (40 * p.width + 40) * 4; return (p.rgba[at], p.rgba[at + 1], p.rgba[at + 2]) }
private func isLike(_ a: RGB, _ b: RGB) -> Bool { abs(Int(a.r) - Int(b.r)) < 40 && abs(Int(a.g) - Int(b.g)) < 40 && abs(Int(a.b) - Int(b.b)) < 40 }

/// After the system's media service restarted, a player gives nothing any more. A new one goes on at the same
/// place, turns the loop, and hands its frames to the same listener.
@MainActor @Test func goesOnWithANewPlayer() async throws {
  let url = try await video([red, red, red, red], [green, green, green, green])
  defer { try? FileManager.default.removeItem(at: url) }
  let movie = try await Movie([url]), heard = Heard()
  heard.listen(to: movie, filling: 16.0 / 9)
  defer { movie.end() }
  movie.follow(playing: true, seen: true)
  try await heard.wait { _ in movie.seconds >= 0.4 }
  let old = movie.player, place = movie.seconds
  old.replaceCurrentItem(with: nil) // as dead as the test can make it
  try await Task.sleep(for: .milliseconds(200))
  let came = heard.pixels.count
  movie.makeAgain()
  #expect(movie.player !== old)
  #expect(abs(movie.seconds - place) < 0.15, "it was at \(place) and is at \(movie.seconds)")
  try await heard.wait { $0.pixels.count > came } // the frame it stands at
  #expect(isLike(topLeft(heard.pixels.last!.0), red))
  #expect(movie.player.rate == 0, "it plays before anybody asked")
  movie.follow(playing: true, seen: true)
  try await heard.wait { isLike(topLeft($0.pixels.last!.0), green) }
  try await heard.wait { isLike(topLeft($0.pixels.last!.0), red) } // round again
}

@Test func readsAFrameAsItReadsAPicture() throws {
  let buffer = try frame([red, green, blue, white])
  CVBufferSetAttachment(buffer, kCVImageBufferCGColorSpaceKey, CGColorSpace(name: CGColorSpace.sRGB)!, .shouldPropagate)
  CVPixelBufferLockBaseAddress(buffer, .readOnly)
  let context = try #require(CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: 640, height: 360, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue))
  let image = try #require(context.makeImage())
  CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
  for shape in [16.0 / 9, 0.46, 1, 2.2] {
    let still = try #require(Pixels(image, filling: shape)), moving = try #require(Pixels(Frame(buffer), filling: shape))
    let most = apart(still, moving)
    #expect(most <= 2, "\(most) of 255 apart in a view of \(shape)")
  }
}

/// iPhones store an upright video on its side, with a note of how to turn it. Apple's own reader
/// of still frames says what is right.
@Test(arguments: [(1.0, 0.0, 0.0, 1.0), (0, 1, -1, 0), (-1, 0, 0, -1), (0, -1, 1, 0), (-1, 0, 0, 1), (1, 0, 0, -1), (0, 1, 1, 0), (0, -1, -1, 0)])
@MainActor func turnsAVideo(_ t: (Double, Double, Double, Double)) async throws {
  let sideways = t.0 == 0
  let across = Double(sideways ? 360 : 640), down = Double(sideways ? 640 : 360)
  let turn = CGAffineTransform(a: t.0, b: t.1, c: t.2, d: t.3, tx: t.0 < 0 || t.2 < 0 ? across : 0, ty: t.1 < 0 || t.3 < 0 ? down : 0)
  let url = try await video([red, green, blue, white], [red, green, blue, white], turn: turn)
  defer { try? FileManager.default.removeItem(at: url) }
  let stills = AVAssetImageGenerator(asset: AVURLAsset(url: url))
  stills.appliesPreferredTrackTransform = true
  let image = try await stills.image(at: .zero).image
  let movie = try await Movie([url]), heard = Heard()
  for shape in [across / down, 0.46] {
    heard.pixels = []
    heard.listen(to: movie, filling: shape)
    try await heard.wait { !$0.pixels.isEmpty }
    let right = try #require(Pixels(image, filling: shape)), most = apart(heard.pixels[0].0, right)
    #expect(most <= 12, "\(most) of 255 apart, turned \(t), in a view of \(shape)")
  }
  movie.end()
}

@Test @MainActor func playsAVideoAsItIsShown() async throws {
  let url = try await video([red, green, blue, white], [blue, white, red, green])
  defer { try? FileManager.default.removeItem(at: url) }
  let movie = try await Movie([url]), heard = Heard()
  movie.isMuted = true
  #expect(abs(movie.length - 2) < 0.05)
  heard.listen(to: movie, filling: 16.0 / 9)

  // Before Play: one frame, the first, and it stands still.
  try await heard.wait { !$0.pixels.isEmpty }
  try await Task.sleep(for: .seconds(0.5))
  #expect(heard.pixels.count <= 2 && isLike(topLeft(heard.pixels[0].0), red))
  #expect(movie.seconds == 0)

  // Playing, with no other test beside it (`swift test --no-parallel`): the colour changes a second in, and the engine has it within 0.1 s.
  movie.follow(playing: true, seen: true)
  try await heard.wait { $0.pixels.contains { isLike(topLeft($0.0), blue) } }
  let change = try #require(heard.pixels.first { isLike(topLeft($0.0), blue) })
  #expect(change.at >= 0.99 && change.at < 1.1, "blue came at \(change.at) s; frames came at \(heard.pixels.map(\.at))")

  // At its end it goes round.
  heard.pixels = []
  try await heard.wait { $0.pixels.contains { isLike(topLeft($0.0), red) } }

  // In the background, and after Stop, nothing comes.
  for (playing, seen) in [(true, false), (false, true)] {
    movie.follow(playing: true, seen: true)
    try await Task.sleep(for: .seconds(0.3))
    movie.follow(playing: playing, seen: seen)
    try await Task.sleep(for: .seconds(0.2))
    heard.pixels = []
    try await Task.sleep(for: .seconds(0.5))
    #expect(heard.pixels.isEmpty, "\(heard.pixels.count) frames after it stopped")
  }

  // Moved by hand while stopped, it shows that place.
  movie.go(to: 1.5)
  try await heard.wait { $0.pixels.contains { isLike(topLeft($0.0), blue) } }
  heard.pixels = []
  movie.go(to: 0.5)
  try await heard.wait { $0.pixels.contains { isLike(topLeft($0.0), red) } }

  // A loop from 0.5 to 0.9 never gets to the blue half.
  movie.loopStartsHere()
  movie.go(to: 0.9)
  movie.loopEndsHere()
  #expect(abs(movie.loop.lowerBound - 0.5) < 0.05 && abs(movie.loop.upperBound - 0.9) < 0.05)
  movie.go(to: 0.5)
  try await Task.sleep(for: .seconds(0.3))
  heard.pixels = []
  movie.follow(playing: true, seen: true)
  try await Task.sleep(for: .seconds(1.5))
  #expect(heard.pixels.count > 15, "only \(heard.pixels.count) frames in 1.5 s")
  #expect(heard.pixels.allSatisfy { isLike(topLeft($0.0), red) })
  movie.end()
}

/// The screen can hang just as a video comes to its end. The video goes round late then, but not to its
/// start: to where it would have been, or it falls behind the sound each time.
/// With a sound of its own the player has more to do for a jump than without.
@Test(.timeLimit(.minutes(1)), arguments: [false, true]) @MainActor func aLateLoopLosesNoTime(hasSound: Bool) async throws {
  let url = hasSound ? try await videoWithATone() : try await video([red, red, red, red], [blue, blue, blue, blue])
  defer { try? FileManager.default.removeItem(at: url) }
  let movie = try await Movie([url]), heard = Heard()
  #expect(movie.hasSound == hasSound)
  movie.isMuted = true
  movie.sounds(through: Engine(sampleRate: 48000))
  heard.listen(to: movie, filling: 16.0 / 9)
  defer { movie.end() }
  try await heard.wait { !$0.pixels.isEmpty }
  movie.follow(playing: true, seen: true)
  func place() -> Double { movie.place }
  let end = movie.length
  func hang(_ seconds: Double) { Thread.sleep(forTimeInterval: seconds) }
  var lost: [Double] = [], later: [Double] = []
  for stall in [0, 0.3, 0.5] {
    try await heard.wait { _ in place() > end - 1.2 && place() < end - 0.4 }
    let (began, from) = (CACurrentMediaTime(), place())
    try await heard.wait { _ in place() > end - 0.15 }
    if stall > 0 { hang(stall) }
    try await heard.wait { _ in place() < end - 0.4 }
    try await Task.sleep(for: .seconds(0.3))
    func behind() -> Double { (CACurrentMediaTime() - began - place() + from).remainder(dividingBy: movie.length) }
    lost.append(behind())
    try await Task.sleep(for: .seconds(0.2)) // a jump that took far too long is made up for by then
    later.append(behind())
  }
  print("seconds lost at the end of a video with\(hasSound ? "" : "out") sound, the screen hanging for 0, 0.3 and 0.5 s: \(lost), and 0.2 s later: \(later)")
  // What it would have lost without allowing for the jump is the two together.
  print("seconds each jump took, allowed and beyond: \(movie.rounds.map { ($0.allowed, $0.lost, $0.isSecondTry ? "second try" : "") })")
  #expect(lost.allSatisfy { abs($0) < 0.1 }, "seconds lost: \(lost)")
  #expect(later.allSatisfy { abs($0) < 0.1 }, "seconds still lost 0.2 s later: \(later)")
}

@Test @MainActor func aPassingColourChangesTheNotes() async throws {
  // Light ones: First Light keeps silent on anything darker than 0.4.
  let yellow: RGB = (240, 230, 60), cyan: RGB = (120, 240, 240)
  let url = try await video([yellow, yellow, yellow, yellow], [cyan, cyan, cyan, cyan])
  defer { try? FileManager.default.removeItem(at: url) }
  let engine = Engine(sampleRate: 48000), movie = try await Movie([url])
  if let patch = Patch.shipped.first { engine.load(patch) }
  engine.setPlaying(true)
  func notes() -> [Double] {
    var left = [Float](repeating: 0, count: 48000), right = left
    engine.render(left: &left, right: &right, frames: 48000)
    return engine.points().compactMap(\.hertz)
  }
  movie.start(filling: 1) { engine.setPicture($0) }
  movie.go(to: 0.5)
  try await Task.sleep(for: .seconds(1))
  let first = notes()
  movie.go(to: 1.5)
  try await Task.sleep(for: .seconds(1))
  let second = notes()
  #expect(!first.isEmpty && !second.isEmpty && first != second, "\(first) then \(second)")
  movie.end()
}

@Test @MainActor func saysThatAFileIsNoVideo() async throws {
  let url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mp4")
  try Data("not a video".utf8).write(to: url)
  defer { try? FileManager.default.removeItem(at: url) }
  await #expect(throws: LiveTrouble.self) { try await Movie([url]) }
}

/// The colour in the middle of each quarter of a film's picture.
private func quarters(of art: FilmArt) throws -> [RGB] {
  var made: CVPixelBuffer?
  CVPixelBufferCreate(nil, art.width, art.height, kCVPixelFormatType_32BGRA, nil, &made)
  let buffer = try #require(made)
  var trails = PointArt()
  art.draw([], at: 0, trails: &trails, into: buffer)
  CVPixelBufferLockBaseAddress(buffer, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
  let base = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self), row = CVPixelBufferGetBytesPerRow(buffer)
  return [(1, 1), (3, 1), (1, 3), (3, 3)].map { x, y in let at = y * art.height / 4 * row + x * art.width / 4 * 4; return (base[at + 2], base[at + 1], base[at]) }
}

@Test func aFilmShowsAFrameUpright() throws {
  let buffer = try frame([red, green, blue, white])
  for (turn, seen) in [(CGImagePropertyOrientation.up, [red, green, blue, white]), (.right, [blue, red, white, green]), (.upMirrored, [green, red, white, blue])] {
    for (w, h) in [(640, 360), (360, 640)] {
      let shown = try quarters(of: try #require(FilmArt(Frame(buffer, turn: turn), like: FilmArt(blackWidth: w, height: h))))
      #expect(zip(shown, seen).allSatisfy(isLike), "turn \(turn.rawValue) at \(w) by \(h): \(shown)")
    }
  }
  #expect(try quarters(of: FilmArt(blackWidth: 320, height: 180)).allSatisfy { $0 == (0, 0, 0) })
}

/// A video plays while it is recorded: the film shows its frames, each at its time.
@Test(.timeLimit(.minutes(1))) @MainActor func recordsTheFramesOfAVideo() async throws {
  let source = try await video([red, red, red, red], [blue, blue, blue, blue]), url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mp4")
  defer { for file in [source, url] { try? FileManager.default.removeItem(at: file) } }
  let movie = try await Movie([source]), heard = Heard()
  movie.isMuted = true
  heard.listen(to: movie, filling: 16 / 9)
  defer { movie.end() }
  try await heard.wait { !$0.pixels.isEmpty }

  // It stands still at its start, and its frame is there at once.
  let recording = try Recording(to: url, sampleRate: 48000, art: FilmArt(blackWidth: 640, height: 360))
  movie.film { recording.show($0) }
  let sound = try #require(AVAudioPCMBuffer(pcmFormat: AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!, frameCapacity: 4800))
  sound.frameLength = 4800
  for side in 0..<2 { sound.floatChannelData![side].update(repeating: 0.1, count: 4800) }
  let began = Recording.now
  var turned: Double?
  for n in 0..<35 {
    if n == 5 { movie.follow(playing: true, seen: true) }
    recording.hear(sound, at: began + Double(n) / 10)
    try await Task.sleep(for: .seconds(max(0, began + Double(n + 1) / 10 - Recording.now)))
    if turned == nil, movie.place >= 1 { turned = Recording.now - began }
  }
  movie.film(nil)
  let film = try await recording.finish(), blueAt = try #require(turned, "the video did not play")
  func colour(_ seconds: Double) async throws -> RGB {
    let look = AVAssetImageGenerator(asset: AVURLAsset(url: film)) // one each time: it may not be shared between threads
    look.requestedTimeToleranceBefore = .zero
    look.requestedTimeToleranceAfter = .zero
    let time = CMTime(seconds: seconds, preferredTimescale: 600)
    let image: CGImage
    do { image = try await look.image(at: time).image } catch {
      // -12431 means that the film has no picture at that time. It was so in PR 121, when the first picture came
      // after 0.3 s (RecordingTests, aFilmBeginsWithAPicture). It still fails here, and says what the film has.
      let shown = try? await AVURLAsset(url: film).loadTracks(withMediaType: .video).first?.load(.timeRange), pace = recording.pace
      Issue.record("""
        no picture at \(seconds) s: \(error). The film shows \(shown?.start.seconds ?? -1) to \(shown?.end.seconds ?? -1) s; the video turned blue at \(blueAt) s;
        \(pace.looks.count) pictures were drawn, from \(pace.looks.first ?? -1) to \(pace.looks.last ?? -1) s, and the encoder refused \(pace.refused)
        """)
      throw error
    }
    return topLeft(try #require(Pixels(image, filling: 16 / 9)))
  }
  let (still, before, after) = (try await colour(0.3), try await colour(max(0.4, blueAt - 0.4)), try await colour(min(3.4, blueAt + 0.4)))
  #expect(isLike(still, red), "standing still: \(still)")
  #expect(isLike(before, red), "0.4 s before the video turns blue: \(before)")
  #expect(isLike(after, blue), "0.4 s after: \(after)")
}
