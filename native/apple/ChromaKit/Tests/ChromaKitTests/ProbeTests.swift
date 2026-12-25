import AVFoundation
import Testing
@testable import ChromaKit

private func said(_ url: URL) async -> String {
  let film = AVURLAsset(url: url)
  var words = "duration \((try? await film.load(.duration).seconds) ?? -1)"
  if let track = try? await film.loadTracks(withMediaType: .video).first {
    if let range = try? await track.load(.timeRange) { words += ", video \(range.start.seconds) to \(range.end.seconds)" }
    if let parts = try? await track.load(.segments) { words += ", segments \(parts.map { "\($0.isEmpty ? "EMPTY " : "")\($0.timeMapping.target.start.seconds)-\($0.timeMapping.target.end.seconds)" })" }
  } else { words += ", NO VIDEO TRACK" }
  var none: [Double] = []
  for at in [0, 0.02, 0.1, 0.2, 0.3, 0.6, 1, 2, 2.5, 2.8, 2.95] {
    let look = AVAssetImageGenerator(asset: film)
    look.requestedTimeToleranceBefore = .zero
    look.requestedTimeToleranceAfter = .zero
    do { _ = try await look.image(at: CMTime(seconds: at, preferredTimescale: 600)) } catch {
      none.append(at)
      if none.count == 1 { words += ", first error \(((error as NSError).userInfo[NSUnderlyingErrorKey] as? NSError)?.code ?? 0)" }
    }
  }
  // The sound: how long, and how much of it is missing.
  if let file = try? AVAudioFile(forReading: url), let all = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)), (try? file.read(into: all)) != nil {
    let side = UnsafeBufferPointer(start: all.floatChannelData![0], count: Int(all.frameLength))
    let quiet = stride(from: 2400, to: side.count - 2400, by: 480).filter { abs(side[$0]) < 0.05 }.count
    words += ", sound \(Double(side.count) / 48000) s with \(quiet * 10) ms silent"
  } else { words += ", sound unread" }
  return words + ", no picture at \(none)"
}
private func tenth() -> AVAudioPCMBuffer {
  let buffer = AVAudioPCMBuffer(pcmFormat: AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!, frameCapacity: 4800)!
  buffer.frameLength = 4800
  for side in 0..<2 { buffer.floatChannelData![side].update(repeating: 0.1, count: 4800) }
  return buffer
}

/// Said at once: a run that hangs keeps what it said before.
private func say(_ words: String) { FileHandle.standardError.write(Data("PROBE \(words)\n".utf8)) }
/// Waits up to half a second; whether it came true.
private func soon(_ isSo: () -> Bool) async -> Bool {
  for _ in 0..<250 { if isSo() { return true }; try? await Task.sleep(for: .milliseconds(2)) }
  return isSo()
}

@Test func probeGaps() async throws {
  for (first, last) in [(0, 29), (5, 29), (0, 10), (5, 10)] {
    let url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mp4")
    let file = try TakeFile(url, sampleRate: 48000, size: (320, 160), live: true)
    var noSound: [Int] = [], noPicture: [Int] = []
    for n in 0..<30 {
      if !(await soon { file.takesSound }) { noSound.append(n) }
      try file.add(tenth())
      if (first...last).contains(n) {
        if !(await soon { file.takesPictures }) { noPicture.append(n) }
        try file.add([], on: FilmArt(blackWidth: 320, height: 160), at: Double(n) / 10)
      }
    }
    say("pictures from \(first) to \(last) tenths of 30: sound refused at \(noSound), pictures refused at \(noPicture); closing")
    try await file.close()
    say("closed: \(await said(url))")
  }
}

private final class Burners: @unchecked Sendable {
  private let lock = NSLock()
  private var over = false
  var isOver: Bool { lock.withLock { over } }
  init(_ count: Int) {
    let until = Date.now + 60
    for _ in 0..<count {
      let one = Thread { var x = 1.0; while !self.isOver, Date.now < until { for _ in 0..<200_000 { x = (x * 1.0000001).truncatingRemainder(dividingBy: 7) + 0.1 } }; if x < 0 { print(x) } }
      one.qualityOfService = .userInitiated
      one.start()
    }
  }
  func end() { lock.withLock { over = true } }
}

@Test func probeBusy() async throws {
  let cores = ProcessInfo.processInfo.activeProcessorCount
  for load in [0, 1, 3] {
    let burners = Burners(load * cores)
    defer { burners.end() }
    for _ in 0..<5 {
      let url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mp4")
      let recording = try Recording(to: url, sampleRate: 48000, art: FilmArt(blackWidth: 640, height: 360))
      let began = Recording.now
      for n in 0..<30 {
        recording.hear(tenth(), at: began + Double(n) / 10)
        try await Task.sleep(for: .seconds(max(0, began + Double(n + 1) / 10 - Recording.now)))
      }
      let pace = recording.pace, asked = Recording.now
      say("load \(load) x \(cores): \(pace.looks.count) drawn, \(pace.looks.first ?? -1) to \(pace.looks.last ?? -1), refused \(pace.refused); finishing")
      let film = try await recording.finish()
      say("finished in \(Recording.now - asked) s: \(await said(film))")
    }
  }
}
