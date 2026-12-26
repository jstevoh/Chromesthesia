import AVFoundation
import Synchronization
import Testing
@testable import ChromaKit

private func place(_ name: String) -> URL { URL.temporaryDirectory.appending(path: "\(UUID().uuidString)-\(name)") }
private func firstLight() throws -> Engine {
  let engine = Engine(sampleRate: 48000)
  engine.load(Patch.shipped[0])
  engine.setPicture(try #require(Pixels(quarters(blueGreen: 0.5), filling: 2)))
  return engine
}
private func still(_ plan: FilmPlan) throws -> StillScene { StillScene(try #require(FilmArt(quarters(blueGreen: 0.5), width: plan.width, height: plan.height))) }
private func small(_ seconds: Int) -> FilmPlan { FilmPlan(width: 640, height: 320, seconds: seconds, pictureRate: 1_500_000) }
private func size(_ url: URL) throws -> Int { try #require(try url.resourceValues(forKeys: [.fileSizeKey]).fileSize) }

/// What is in a film, as the players see it: when each picture is shown, and the left side's sound.
private func read(_ url: URL) async throws -> (times: [Double], sound: [Float]) {
  let film = AVURLAsset(url: url), reader = try AVAssetReader(asset: film)
  let pictures = AVAssetReaderTrackOutput(track: try #require(try await film.loadTracks(withMediaType: .video).first), outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange])
  let sound = AVAssetReaderTrackOutput(track: try #require(try await film.loadTracks(withMediaType: .audio).first), outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMIsFloatKey: true, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsNonInterleaved: false])
  for output in [pictures, sound] { reader.add(output) }
  #expect(reader.startReading())
  var times: [Double] = [], samples: [Float] = []
  while let next = pictures.copyNextSampleBuffer() { if CMSampleBufferGetNumSamples(next) > 0 { times.append(CMSampleBufferGetPresentationTimeStamp(next).seconds) } }
  while let next = sound.copyNextSampleBuffer() {
    guard let block = CMSampleBufferGetDataBuffer(next) else { continue }
    var both = [Float](repeating: 0, count: CMBlockBufferGetDataLength(block) / 4)
    both.withUnsafeMutableBytes { _ = CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: $0.count, destination: $0.baseAddress!) }
    samples += stride(from: 0, to: both.count, by: 2).map { both[$0] }
  }
  #expect(reader.status == .completed)
  return (times, samples)
}
private func alone(_ seconds: Int) async throws -> [Float] {
  let url = place("alone.wav")
  defer { try? FileManager.default.removeItem(at: url) }
  try await firstLight().export(to: url, seconds: seconds)
  let file = try AVAudioFile(forReading: url), buffer = try #require(AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)))
  try file.read(into: buffer)
  return Array(UnsafeBufferPointer(start: buffer.floatChannelData![0], count: Int(buffer.frameLength)))
}
/// By how many samples `a` is behind `b` around a time, and how far under the sound the difference is then.
private func behind(_ a: [Float], _ b: [Float], at seconds: Double) -> (samples: Int, decibels: Double) {
  let from = Int(seconds * 48000), long = 2400
  func difference(_ lag: Int) -> Double { (0..<long).reduce(0.0) { let d = Double(a[from + $1 + lag] - b[from + $1]); return $0 + d * d } }
  let coarse = stride(from: -2400, through: 2400, by: 8).min { difference($0) < difference($1) }!
  let best = (coarse - 8...coarse + 8).min { difference($0) < difference($1) }!
  return (best, 10 * log10(difference(best) / (0..<long).reduce(1e-20) { $0 + Double(b[from + $1] * b[from + $1]) }))
}
private func picture(_ url: URL, at seconds: Double) async throws -> Pixels {
  let look = AVAssetImageGenerator(asset: AVURLAsset(url: url))
  look.requestedTimeToleranceBefore = .zero
  look.requestedTimeToleranceAfter = .zero
  return try #require(Pixels(try await look.image(at: CMTime(seconds: seconds, preferredTimescale: 600)).image, filling: 2))
}
private func far(_ a: Pixels, _ b: Pixels) -> Int { zip(a.rgba, b.rgba).filter { abs(Int($0) - Int($1)) > 40 }.count }

@Test(.timeLimit(.minutes(2))) func aFilmLeftInTheMiddleIsWhole() async throws {
  let plain = place("plain.mp4"), left = place("left.mp4"), plan = small(23), gate = FilmGate(), said = Mutex<(waits: Int, lefts: Int, isDone: Bool)>((0, 0, false))
  defer { for url in [plain, left] { try? FileManager.default.removeItem(at: url) } }
  let first = try await firstLight().film(to: plain, plan, still(plan))
  // Out of sight for half a second, in the middle of the second part.
  let second = try await firstLight().film(to: left, plan, still(plan), gate: gate, progress: { progress in
    let leaves = said.withLock {
      if progress.isWaiting { $0.waits += 1 }
      if progress.left != nil { $0.lefts += 1 }
      let leaves = progress.done > 0.6 && !$0.isDone
      if leaves { $0.isDone = true }
      return leaves
    }
    if leaves {
      gate.shut()
      Task { try await Task.sleep(for: .seconds(0.5)); gate.open() }
    }
  })
  #expect(first == FilmResult(seconds: 23, isShort: false) && second == first)
  let (waits, lefts, _) = said.withLock { $0 }
  #expect(waits == 1 && lefts > 10, "waited \(waits) times, told the time left \(lefts) times")

  let sound = try await alone(23)
  for url in [plain, left] {
    let film = try await read(url), track = try #require(try await AVURLAsset(url: url).loadTracks(withMediaType: .video).first)
    #expect(film.times.count == 690, "\(film.times.count) pictures")
    #expect(zip(film.times, 0...).allSatisfy { abs($0 - Double($1) / 30) < 0.001 }, "a picture out of its time")
    #expect(try await track.load(.formatDescriptions).count == 1, "the parts are not alike")
    #expect(try await track.load(.segments).count == 1, "the film is a list of cuts")
    #expect(abs(film.sound.count - 23 * 48000) < 100, "\(film.sound.count - 23 * 48000) samples too many")
    for seconds in [1.0, 9.95, 14, 19.95, 22] {
      let (samples, decibels) = behind(film.sound, sound, at: seconds)
      print("the sound at \(seconds) s is \(samples) samples behind, \(decibels) dB")
      #expect(abs(samples) <= 48 && decibels < -15)
    }
  }
  for seconds in [9.9, 10.0, 12, 16, 20, 22.5] { #expect(far(try await picture(plain, at: seconds), try await picture(left, at: seconds)) < 200, "another picture at \(seconds) s") }
  #expect((try? FileManager.default.contentsOfDirectory(atPath: FilmPlan.workshop.path))?.isEmpty ?? true)
}

@Test(.timeLimit(.minutes(1))) func aFullDiskKeepsWhatFits() async throws {
  let url = place("short.mp4"), plan = small(60), room = 3 * plan.bytes(of: 20) + FilmPlan.spare + 1000
  defer { try? FileManager.default.removeItem(at: url) }
  @Sendable func free(_ folder: URL) -> Int64 {
    let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.fileSizeKey])) ?? []
    return room - files.reduce(0) { $0 + Int64((try? $1.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0) }
  }
  let result = try await firstLight().film(to: url, plan, still(plan), free: free)
  #expect(result.isShort && result.seconds >= 20 && result.seconds < 60, "\(result)")
  let film = try await read(url)
  #expect(film.times.count == Int(result.seconds * 30))
  #expect(abs(Double(film.sound.count) / 48000 - result.seconds) < 0.05)
  // It ends with a fade and not in the middle of a wave.
  #expect(film.sound.suffix(100).allSatisfy { abs($0) < 0.02 }, "\(film.sound.suffix(100).map(abs).max() ?? 9)")

  await #expect(throws: RecordingProblem.self) { try await firstLight().film(to: url, plan, still(plan), free: { _ in FilmPlan.spare }) }
}

@Test(.timeLimit(.minutes(1))) func aCancelledFilmLeavesNothing() async throws {
  let url = place("never.mp4"), engine = try firstLight(), plan = small(600), scene = try still(plan)
  let task = Task { try await engine.film(to: url, plan, scene) }
  try await Task.sleep(for: .milliseconds(1500))
  task.cancel()
  await #expect(throws: CancellationError.self) { try await task.value }
  #expect(!FileManager.default.fileExists(atPath: url.path))
  #expect((try? FileManager.default.contentsOfDirectory(atPath: FilmPlan.workshop.path))?.isEmpty ?? true)
}

/// How long the real sizes take and how large they get: read in the log, and held to what the app tells before.
/// A push makes one whole part, and less of 4K, whose pictures take GitHub's Mac 0.2 s each. The full set makes
/// 20 s of each, two parts joined: apple-simulators.yml sets CHROMESTHESIA_LONG_FILMS, because the label `full`
/// can come after the kit's tests have started.
private let realSizes = ProcessInfo.processInfo.environment["CHROMESTHESIA_LONG_FILMS"] == "1"
  ? [FilmPlan(for: .tiktok, seconds: 20), FilmPlan(for: .youtube, seconds: 20, in4K: true)]
  : [FilmPlan(for: .tiktok, seconds: 10), FilmPlan(for: .youtube, seconds: 4, in4K: true)]
@Test(.timeLimit(.minutes(5)), arguments: realSizes) func takesNoMoreRoomThanItSays(_ plan: FilmPlan) async throws {
  let url = place("full.mp4"), began = Recording.now
  defer { try? FileManager.default.removeItem(at: url) }
  _ = try await firstLight().film(to: url, plan, still(plan))
  let took = Recording.now - began, bytes = try size(url)
  print("a film of \(plan.width) by \(plan.height), \(plan.seconds) s: \(took) s to make, \(bytes) bytes, \(Double(bytes) / Double(plan.bytes)) of what was told")
  #expect(bytes <= Int(plan.bytes))
  #expect(try await AVURLAsset(url: url).loadTracks(withMediaType: .video).first?.load(.naturalSize) == CGSize(width: plan.width, height: plan.height))
}
