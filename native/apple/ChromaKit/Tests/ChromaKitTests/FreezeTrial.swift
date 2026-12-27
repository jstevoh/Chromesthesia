import AVFoundation
import Testing
@testable import ChromaKit

/// The clip again with a whole picture every `every` frames.
private func again(_ url: URL, every: Int) async throws -> URL {
  let asset = AVURLAsset(url: url), track = try #require(try await asset.loadTracks(withMediaType: .video).first)
  let size = try await track.load(.naturalSize), out = URL.temporaryDirectory.appending(path: "freeze-\(every)-\(UUID().uuidString).mp4")
  let reader = try AVAssetReader(asset: asset), from = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange])
  reader.add(from)
  let writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
  let to = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: Int(size.width), AVVideoHeightKey: Int(size.height), AVVideoCompressionPropertiesKey: [AVVideoMaxKeyFrameIntervalKey: every, AVVideoAverageBitRateKey: 900_000]])
  writer.add(to)
  #expect(reader.startReading() && writer.startWriting())
  writer.startSession(atSourceTime: .zero)
  while let next = from.copyNextSampleBuffer() {
    while !to.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(5)) }
    to.append(next)
  }
  to.markAsFinished()
  await writer.finishWriting()
  #expect(writer.status == .completed)
  return out
}
private final class Hogs: @unchecked Sendable {
  var on = true
  init(_ count: Int) { for _ in 0..<count { let t = Thread { [self] in var x = 1.0; while on { for _ in 0..<100_000 { x = (x * 1.0000001).truncatingRemainder(dividingBy: 7) } }; if x < 0 { print(x) } }; t.qualityOfService = .userInteractive; t.start() } }
}
/// For one run only. FREEZE_CLIP: a clip. FREEZE_HOGS: threads that keep the processors busy, 0 to 3 of these numbers.
@MainActor @Test(.enabled(if: ProcessInfo.processInfo.environment["FREEZE_CLIP"] != nil)) func freezes() async throws {
  let env = ProcessInfo.processInfo.environment, clip = URL(filePath: try #require(env["FREEZE_CLIP"]))
  print("FREEZE processors \(ProcessInfo.processInfo.activeProcessorCount)")
  let clips: [(String, URL)] = [("as shipped", clip), ("every 12", try await again(clip, every: 12)), ("every 4", try await again(clip, every: 4))]
  for hogs in (env["FREEZE_HOGS"] ?? "0").split(separator: ",").compactMap({ Int($0) }) {
    for (name, url, helps) in [(clips[0].0, clips[0].1, false), (clips[0].0, clips[0].1, true), (clips[1].0, clips[1].1, false), (clips[2].0, clips[2].1, false)] {
      Movie.helps = helps
      let movie = try await Movie([url])
      movie.start(filling: 0.6) { _ in }
      movie.follow(playing: true, seen: true)
      try await Task.sleep(for: .seconds(2))
      var behind: [String] = [], unasked = 0.0, new = 0, looks = 0
      for _ in 0..<6 {
        movie.measureAgain()
        // Busy for 3 s, then left alone for 3 s.
        let h = Hogs(hogs)
        try await Task.sleep(for: .seconds(3))
        h.on = false
        try await Task.sleep(for: .seconds(3))
        let p = movie.pace
        behind.append(String(format: "%.2f", p.behind)); unasked = max(unasked, p.unasked); new += p.new; looks += p.looks
      }
      print("FREEZE hogs \(hogs), whole pictures \(name), helped \(helps) \(movie.helped)x: behind \(behind.joined(separator: " ")) s, longest unasked \(String(format: "%.3f", unasked)) s, \(new) frames of about \(36 * 24), \(looks) looks")
      movie.end()
    }
  }
}

#if os(macOS)
@discardableResult private func shell(_ line: String) -> String {
  let it = Process(), out = Pipe()
  it.executableURL = URL(filePath: "/bin/bash"); it.arguments = ["-c", line]; it.standardOutput = out; it.standardError = out
  try? it.run()
  let said = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
  it.waitUntilExit()
  return said
}
/// The system's decoder held up for a moment, as a starved machine does it: how long does the picture stand still?
@MainActor @Test(.enabled(if: ProcessInfo.processInfo.environment["STALL_CLIP"] != nil)) func stalls() async throws {
  let clip = URL(filePath: try #require(ProcessInfo.processInfo.environment["STALL_CLIP"]))
  let clips = [("as shipped", clip), ("every 12", try await again(clip, every: 12))]
  func open(_ url: URL) async throws -> Movie {
    let movie = try await Movie([url])
    movie.start(filling: 0.6) { _ in }
    movie.follow(playing: true, seen: true)
    try await Task.sleep(for: .seconds(3))
    return movie
  }
  let first = try await open(clip)
  print(shell("ps -Axo pid,%cpu,comm | grep -iE 'decoder|mediaplay|coremedia|mediaserver|videotoolbox' | grep -v grep").split(separator: "\n").map { "STALL runs: \($0)" }.joined(separator: "\n"))
  first.end()
  for (who, held) in [("nobody", 0.5), ("VTDecoderXPC", 0.3), ("VTDecoderXPC", 0.7), ("mediaplaybackd", 0.3), ("mediaplaybackd", 0.7)] {
    if who != "nobody", shell("pgrep \(who)").isEmpty { print("STALL no \(who)"); continue }
    for (name, url) in clips {
      for helps in [false, true] {
        Movie.helps = helps
        let movie = try await open(url)
        var stood: [String] = [], slip: [String] = []
        for _ in 0..<8 {
          Task.detached { shell("sudo -n pkill -STOP \(who); sleep \(held); sudo -n pkill -CONT \(who)") }
          let begin = CACurrentMediaTime(), place = movie.player.currentTime().seconds
          var last = movie.feed.lastNew, longest = 0.0
          while CACurrentMediaTime() < begin + 3.3 {
            try await Task.sleep(for: .milliseconds(5))
            let new = movie.feed.lastNew
            longest = max(longest, max(new, CACurrentMediaTime()) - last)
            last = new
          }
          let went = movie.player.currentTime().seconds - place
          stood.append(String(format: "%.2f", longest)); slip.append(String(format: "%.2f", went - (CACurrentMediaTime() - begin)))
        }
        print("STALL \(who) held \(held) s, \(name), helped \(helps) \(movie.helped)x: stood \(stood.joined(separator: " ")) s; clock slipped \(slip.joined(separator: " "))")
        movie.end()
      }
    }
  }
}
#endif
/// The same, held up from outside while this runs: in a simulator, where the decoder is iOS's.
@MainActor @Test(.enabled(if: ProcessInfo.processInfo.environment["STAND_CLIP"] != nil)) func stands() async throws {
  let clip = URL(filePath: try #require(ProcessInfo.processInfo.environment["STAND_CLIP"]))
  for round in 0..<2 {
    for (name, url) in [("as shipped", clip), ("every 12", try await again(clip, every: 12))] {
      for helps in [false, true] {
        Movie.helps = helps
        let movie = try await Movie([url])
        movie.start(filling: 0.6) { _ in }
        movie.follow(playing: true, seen: true)
        try await Task.sleep(for: .seconds(3))
        let begin = CACurrentMediaTime()
        var last = movie.feed.lastNew, stood: [String] = []
        while CACurrentMediaTime() < begin + 48 {
          try await Task.sleep(for: .milliseconds(4))
          let new = movie.feed.lastNew
          if new - last > 0.15 { stood.append(String(format: "%.2f to %.2f", new - last, movie.place)) }
          last = new
        }
        print("STAND \(round) \(name), helped \(helps) \(movie.helped)x: \(stood.joined(separator: ", "))")
        movie.end()
      }
    }
  }
}
