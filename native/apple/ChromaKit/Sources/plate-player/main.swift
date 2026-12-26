// Plays Chromesthesia from a film as ChromaGlass will from its plate (plan/2.77.md): the film's frames go into surfaces like
// the plate's, on a screen's clock, and through the same door.
//
//   swift run -c release plate-player film.mp4 [--patch <name>] [--seconds 20] [--size 3840x2160] [--half] [--p3] [--fps 60]
//     [--tempo 120] [--record out.wav] [--silent] [--leave-out]
//
// --half and --p3 are a plate on a bright screen. --silent opens no speakers and works the sound out as fast as it is played. --leave-out also
// taps the Mac's sound twice, with and without ours, and says how loud each is; macOS asks for permission first.
#if os(macOS)
import AVFoundation
import AppKit
import ChromaInside
import CoreAudio
import CoreImage
import IOSurface
import Synchronization

struct Wish {
  var film = "", patch: String?, seconds = 20.0, size = (width: 3840, height: 2160), isHalf = false, isP3 = false, fps = 60.0, tempo: Double?, record: String?, isSilent = false, leavesOut = false
  init(_ words: [String]) {
    var words = words[...]
    func fail() -> Never { print("see the top of plate-player/main.swift"); exit(2) }
    func next() -> String {
      guard let word = words.popFirst() else { fail() }
      return word
    }
    func number() -> Double {
      guard let number = Double(next()) else { fail() }
      return number
    }
    while let word = words.popFirst() {
      switch word {
      case "--patch": patch = next()
      case "--seconds": seconds = number()
      case "--size":
        let sides = next().split(separator: "x").compactMap { Int($0) }
        guard sides.count == 2 else { fail() }
        size = (sides[0], sides[1])
      case "--half": isHalf = true
      case "--p3": isP3 = true
      case "--fps": fps = number()
      case "--tempo": tempo = number()
      case "--record": record = next()
      case "--silent": isSilent = true
      case "--leave-out": leavesOut = true
      default: if word.hasPrefix("--") || !film.isEmpty { fail() } else { film = word }
      }
    }
    if film.isEmpty { fail() }
  }
}

/// ChromaGlass's side: surfaces in a ring, each drawn, shown and lent. All on `frames`, as its plate is.
final class Plate: @unchecked Sendable {
  private struct Surface { let memory: IOSurfaceRef; var isLent = false }
  private var surfaces: [Surface] = [], next = 0
  private let reader: AVAssetReader, output: AVAssetReaderTrackOutput, track: AVAssetTrack, asset: AVAsset, wish: Wish
  private let context = CIContext(options: [.cacheIntermediates: false]), colours: CGColorSpace
  private(set) var shown = 0, taken = 0, lateForRing = 0, mostAsking = 0.0

  init(_ wish: Wish) async throws {
    self.wish = wish
    asset = AVURLAsset(url: URL(filePath: wish.film))
    guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw CocoaError(.fileReadCorruptFile) }
    self.track = track
    reader = try AVAssetReader(asset: asset)
    output = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    reader.add(output)
    reader.startReading()
    colours = CGColorSpace(name: wish.isP3 ? (wish.isHalf ? CGColorSpace.extendedDisplayP3 : CGColorSpace.displayP3) : (wish.isHalf ? CGColorSpace.extendedSRGB : CGColorSpace.sRGB))!
    let bytes = wish.isHalf ? 8 : 4
    for _ in 0..<5 {
      let shape: [CFString: Any] = [kIOSurfaceWidth: wish.size.width, kIOSurfaceHeight: wish.size.height, kIOSurfaceBytesPerElement: bytes,
        kIOSurfaceBytesPerRow: IOSurfaceAlignProperty(kIOSurfaceBytesPerRow, wish.size.width * bytes), kIOSurfacePixelFormat: wish.isHalf ? 0x5247_6841 : 0x4247_5241]
      guard let memory = IOSurfaceCreate(shape as CFDictionary) else { throw CocoaError(.fileWriteOutOfSpace) }
      surfaces.append(Surface(memory: memory))
    }
  }

  /// One frame of the screen. false at the film's end.
  func show(to synth: Chromesthesia, on frames: DispatchQueue) -> Bool {
    let i = next
    guard !surfaces[i].isLent else { lateForRing += 1; return true }
    guard let sample = output.copyNextSampleBuffer(), let buffer = CMSampleBufferGetImageBuffer(sample) else { return false }
    next = (next + 1) % surfaces.count
    let film = CIImage(cvPixelBuffer: buffer), to = CGRect(x: 0, y: 0, width: wish.size.width, height: wish.size.height)
    let task = try? context.startTask(toRender: film.transformed(by: CGAffineTransform(scaleX: to.width / film.extent.width, y: to.height / film.extent.height)), from: to,
      to: CIRenderDestination(ioSurface: unsafeBitCast(surfaces[i].memory, to: IOSurface.self)).with(colours), at: .zero)
    _ = try? task?.waitUntilCompleted()
    shown += 1

    // From here on it is what DawnPlate.tookFrame will do.
    let now = CACurrentMediaTime()
    if synth.plate.wants(at: now) {
      surfaces[i].isLent = true
      if synth.plate.push(surfaces[i].memory, isP3: wish.isP3, at: now, release: { [weak self] in
        guard let self else { return }
        frames.async { self.surfaces[i].isLent = false }
      }) { taken += 1 } else { surfaces[i].isLent = false }
    }
    mostAsking = max(mostAsking, (CACurrentMediaTime() - now) * 1000)
    return true
  }
}
extension CIRenderDestination {
  func with(_ colours: CGColorSpace) -> CIRenderDestination { colorSpace = colours; return self }
}

/// The loudest sample of what the Mac plays, as ChromaGlass's SystemSound hears it.
final class Tap: @unchecked Sendable {
  private var tap = AudioObjectID(kAudioObjectUnknown), device = AudioObjectID(kAudioObjectUnknown), proc: AudioDeviceIOProcID?
  private let most = Mutex<Float>(0), calls = Mutex(0)
  var heard: (peak: Float, calls: Int) { (most.withLock { $0 }, calls.withLock { $0 }) }

  init?(without processes: [AudioObjectID]) {
    let what = CATapDescription(stereoGlobalTapButExcludeProcesses: processes)
    what.uuid = UUID()
    what.isPrivate = true
    guard AudioHardwareCreateProcessTap(what, &tap) == noErr else { return nil }
    let around: [String: Any] = [kAudioAggregateDeviceNameKey: "plate-player", kAudioAggregateDeviceUIDKey: UUID().uuidString, kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceTapAutoStartKey: true, kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: what.uuid.uuidString]]]
    guard AudioHardwareCreateAggregateDevice(around as CFDictionary, &device) == noErr else { return nil }
    guard AudioDeviceCreateIOProcIDWithBlock(&proc, device, nil, { [weak self] _, input, _, _, _ in
      guard let self else { return }
      var peak: Float = 0
      for buffer in UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input)) {
        guard let data = buffer.mData?.assumingMemoryBound(to: Float.self) else { continue }
        for k in 0..<Int(buffer.mDataByteSize) / 4 { peak = max(peak, abs(data[k])) }
      }
      most.withLock { $0 = max($0, peak) }
      calls.withLock { $0 += 1 }
    }) == noErr, AudioDeviceStart(device, proc) == noErr else { return nil }
  }
  func end() {
    if let proc { AudioDeviceStop(device, proc); AudioDeviceDestroyIOProcID(device, proc) }
    AudioHardwareDestroyAggregateDevice(device)
    AudioHardwareDestroyProcessTap(tap)
  }
}

final class Loudest: Sendable {
  private let most = Mutex<Float>(0)
  var peak: Float { most.withLock { $0 } }
  func hear(_ peak: Float) { most.withLock { $0 = max($0, peak) } }
}

/// Not at the top of the file: what is there belongs to the main thread, and so would the timers and the sound.
nonisolated func run(_ wish: Wish) async throws {
  let synth = Chromesthesia()
  if let name = wish.patch, let trouble = synth.take(["do": "patch", "id": name]) { print(trouble); exit(2) }
  if let tempo = wish.tempo { synth.beat.set(tempo: tempo, beat: 0, at: CACurrentMediaTime()) }
  let plate = try await Plate(wish), frames = DispatchQueue(label: "plate.frames", qos: .userInteractive)

  let format = AVAudioFormat(standardFormatWithSampleRate: synth.sampleRate, channels: 2)!
  let file = try wish.record.map { try AVAudioFile(forWriting: URL(filePath: $0), settings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: synth.sampleRate, AVNumberOfChannelsKey: 2, AVLinearPCMBitDepthKey: 16]) }
  let loudest = Loudest()
  @Sendable func keep(_ sound: AVAudioPCMBuffer) {
    try? file?.write(from: sound)
    guard let sides = sound.floatChannelData else { return }
    var peak: Float = 0
    for side in 0..<2 { for k in 0..<Int(sound.frameLength) { peak = max(peak, abs(sides[side][k])) } }
    loudest.hear(peak)
  }

  synth.play()
  let speakers = Speakers(synth), began = CACurrentMediaTime()
  var slowSound: (any DispatchSourceTimer)?
  if wish.isSilent {
    let clock = DispatchSource.makeTimerSource(flags: .strict, queue: DispatchQueue(label: "plate.sound", qos: .userInteractive)), sound = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 480)!
    nonisolated(unsafe) let buffer = sound
    clock.schedule(deadline: .now(), repeating: .milliseconds(10))
    clock.setEventHandler {
      buffer.frameLength = 480
      synth.render(left: buffer.floatChannelData![0], right: buffer.floatChannelData![1], frames: 480, at: CACurrentMediaTime())
      keep(buffer)
    }
    clock.resume()
    slowSound = clock
  } else {
    speakers.listen { sound, _ in keep(sound) }
    let isOn = await withCheckedContinuation { go in speakers.start(trouble: { print($0) }, done: { go.resume(returning: $0) }) }
    guard isOn else { exit(1) }
  }

  var taps: (all: Tap, others: Tap)?
  if wish.leavesOut {
    guard let us = OurSound.process else { print("Core Audio doesn't know this program"); exit(1) }
    guard let all = Tap(without: []), let others = Tap(without: [us]) else { print("the Mac gave no tap"); exit(1) }
    taps = (all, others)
  }

  let isOver = DispatchSemaphore(value: 0)
  let screen = DispatchSource.makeTimerSource(flags: .strict, queue: frames)
  screen.schedule(deadline: .now(), repeating: 1 / wish.fps)
  screen.setEventHandler { if CACurrentMediaTime() - began > wish.seconds || !plate.show(to: synth, on: frames) { screen.cancel(); isOver.signal() } }
  screen.resume()
  await withCheckedContinuation { go in DispatchQueue.global().async { isOver.wait(); go.resume() } }

  let count = synth.plate.count, spent = CACurrentMediaTime() - began
  print(String(format: "plate     %d frames shown in %.1f s, %d taken, %d read, %d refused, the ring full %d times", plate.shown, spent, plate.taken, count.read, count.refused, plate.lateForRing))
  print(String(format: "cost      %.2f ms to read one, at most %.2f, off the plate's thread; at most %.3f ms on it", count.total / Double(max(1, count.read)), count.slowest, plate.mostAsking))
  print(String(format: "sound     loudest %.3f", loudest.peak))
  synth.stop()
  if let taps {
    let all = taps.all.heard, others = taps.others.heard
    print(String(format: "heard     by a tap on everything %.3f (%d calls), by one without us %.3f (%d calls)", all.peak, all.calls, others.peak, others.calls))
    taps.all.end()
    taps.others.end()
  }
  slowSound?.cancel()
  speakers.stop()
}
try await run(Wish(Array(CommandLine.arguments.dropFirst())))
#else
print("plate-player needs a Mac")
#endif
