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
  return words + ", no picture at \(none)"
}
private func tenth() -> AVAudioPCMBuffer {
  let buffer = AVAudioPCMBuffer(pcmFormat: AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!, frameCapacity: 4800)!
  buffer.frameLength = 4800
  for side in 0..<2 { buffer.floatChannelData![side].update(repeating: 0.1, count: 4800) }
  return buffer
}

@Test(.timeLimit(.minutes(5))) func probeGaps() async throws {
  for (first, last) in [(0, 29), (5, 29), (0, 10), (5, 10)] {
    let url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mp4")
    let file = try TakeFile(url, sampleRate: 48000, size: (320, 160), live: true)
    for n in 0..<30 {
      while !file.takesSound { try await Task.sleep(for: .milliseconds(2)) }
      try file.add(tenth())
      if (first...last).contains(n) {
        while !file.takesPictures { try await Task.sleep(for: .milliseconds(2)) }
        try file.add([], on: FilmArt(blackWidth: 320, height: 160), at: Double(n) / 10)
      }
    }
    try await file.close()
    print("PROBE pictures from \(Double(first) / 10) to \(Double(last) / 10) of 3 s: \(await said(url))")
  }
}

@Test(.timeLimit(.minutes(9))) func probeBusy() async throws {
  let cores = ProcessInfo.processInfo.activeProcessorCount
  for load in [0, 1, 3, 6] {
    let stop = UnsafeMutablePointer<Bool>.allocate(capacity: 1)
    stop.initialize(to: false)
    nonisolated(unsafe) let flag = stop
    for _ in 0..<(load * cores) {
      let burner = Thread { var x = 1.0; while !flag.pointee { for _ in 0..<10000 { x = (x * 1.0000001).truncatingRemainder(dividingBy: 7) + 0.1 } }; if x < 0 { print(x) } }
      burner.qualityOfService = .userInitiated
      burner.start()
    }
    for _ in 0..<5 {
      let url = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mp4")
      let recording = try Recording(to: url, sampleRate: 48000, art: FilmArt(blackWidth: 640, height: 360))
      let began = Recording.now
      for n in 0..<30 {
        recording.hear(tenth(), at: began + Double(n) / 10)
        try await Task.sleep(for: .seconds(max(0, began + Double(n + 1) / 10 - Recording.now)))
      }
      let film = try await recording.finish(), pace = recording.pace
      print("PROBE load \(load) x \(cores) cores: \(pace.looks.count) drawn, \(pace.looks.first ?? -1) to \(pace.looks.last ?? -1), refused \(pace.refused); \(await said(film))")
    }
    flag.pointee = true
    try await Task.sleep(for: .seconds(1))
  }
}
