@testable import ChromaKit
import Foundation
import Synchronization
import Testing
@testable import ChromaInside

/// Frames as another program keeps them, with room after each row.
private final class Memory: @unchecked Sendable { // written before it is lent
  let shape: FrameShape, bytes: UnsafeMutableRawPointer
  init(_ kind: FrameShape.Kind, isP3: Bool = false, width: Int = 1326, height: Int = 684, _ colour: (Int, Int) -> (Float, Float, Float)) {
    let each = kind == .bgra8 ? 4 : 8, row = (width * each + 63) / 64 * 64
    shape = FrameShape(width: width, height: height, row: row, kind: kind, isP3: isP3)
    bytes = .allocate(byteCount: row * height, alignment: 64)
    bytes.initializeMemory(as: UInt8.self, repeating: 0xff, count: row * height)
    for y in 0..<height { for x in 0..<width {
      let (r, g, b) = colour(x, y), at = bytes + y * row + x * each
      if kind == .bgra8 { for (k, v) in [b, g, r].enumerated() { at.storeBytes(of: UInt8(v * 255), toByteOffset: k, as: UInt8.self) } }
      else { for (k, v) in [r, g, b].enumerated() { at.storeBytes(of: Self.half(v), toByteOffset: k * 2, as: UInt16.self) } }
    } }
  }
  deinit { bytes.deallocate() }
  /// For 0 and what is not tiny. Intel Macs have no Float16.
  private static func half(_ v: Float) -> UInt16 { v == 0 ? 0 : UInt16((Int(v.exponent) + 15) << 10 | Int(v.significandBitPattern >> 13)) }
}
extension PlateDoor {
  fileprivate func push(_ memory: Memory, at time: Double, release: @escaping @Sendable () -> Void = {}) -> Bool { push(memory.shape, at: time, lend: { $0(UnsafeRawPointer(memory.bytes)) }, release: release) }
}
private func quarters(_ x: Int, _ y: Int) -> (Float, Float, Float) { x < 663 ? (y < 342 ? (1, 0, 0) : (0, 0.5, 1)) : (y < 342 ? (0, 1, 0) : (1, 1, 1)) }

private func hear(_ synth: Chromesthesia, _ seconds: Double, from start: Double? = nil, frames: Int = 480) -> [Float] {
  var left = [Float](repeating: 0, count: frames), right = left, all: [Float] = []
  for k in 0..<Int(seconds * synth.sampleRate) / frames {
    synth.render(left: &left, right: &right, frames: frames, at: start.map { $0 + Double(k * frames) / synth.sampleRate })
    all += left
  }
  return all
}
private func loudest(_ sound: [Float]) -> Float { sound.reduce(0) { max($0, abs($1)) } }
/// The door reads on a queue of its own.
private func settle(_ door: PlateDoor, read: Int) async throws {
  for _ in 0..<500 where door.count.read + door.count.refused < read { try await Task.sleep(for: .milliseconds(5)) }
  #expect(door.count.read + door.count.refused == read)
}

@Test(arguments: [(FrameShape.Kind.bgra8, false), (.rgbaHalf, false)]) func readsAPlateTheRightWayUp(kind: FrameShape.Kind, isP3: Bool) throws {
  let memory = Memory(kind, isP3: isP3, quarters), p = try #require(Pixels(memory.bytes, memory.shape))
  func at(_ x: Int, _ y: Int) -> [UInt8] { Array(p.rgba[((y * p.width + x) * 4)..<((y * p.width + x) * 4 + 4)]) }
  #expect(at(40, 40) == [255, 0, 0, 255])
  #expect(at(280, 40) == [0, 255, 0, 255])
  #expect(at(40, 140)[2] == 255 && abs(Int(at(40, 140)[1]) - 127) <= 1)
  #expect(at(280, 140) == [255, 255, 255, 255])
  #expect(Pixels(memory.bytes, FrameShape(width: 1326, height: 684, row: 100, kind: kind)) == nil, "a row shorter than its pixels")
}

@Test func aPlateIsHeardOnlyWhilePlaying() async throws {
  let synth = Chromesthesia(), bright = Memory(.bgra8, quarters), dark = Memory(.bgra8) { _, _ in (0, 0, 0) }
  #expect(!synth.plate.wants(at: 0), "nothing is read before Play")
  synth.play()
  #expect(loudest(hear(synth, 0.5)) == 0, "no picture yet")
  #expect(synth.plate.push(bright, at: 1))
  try await settle(synth.plate, read: 1)
  #expect(loudest(hear(synth, 2)) > 0.02)
  #expect(synth.points.count == 16 && synth.points.contains { $0.hertz != nil })
  #expect(synth.plate.push(dark, at: 2))
  try await settle(synth.plate, read: 2)
  _ = hear(synth, 12) // rings out
  #expect(loudest(hear(synth, 0.5)) < 0.001, "a dark plate is silent")
  synth.stop()
  #expect(!synth.plate.wants(at: 3))
}

@Test func theDoorTakesFewFramesAndGivesEachBack() async throws {
  let synth = Chromesthesia(), memory = Memory(.rgbaHalf, isP3: true, quarters), back = Mutex(0)
  synth.play()
  var taken = 0
  for k in 0..<120 { // two seconds of a 60 Hz screen, faster than life
    let time = Double(k) / 60 + (k % 3 == 0 ? 0.0004 : 0)
    guard synth.plate.wants(at: time) else { continue }
    if synth.plate.push(memory, at: time, release: { back.withLock { $0 += 1 } }) { taken += 1 }
    try await settle(synth.plate, read: taken)
  }
  #expect(taken == 60)
  #expect(back.withLock { $0 } == taken)
  // One that can't be read is given back too, and the next one is taken.
  let isTaken = synth.plate.push(memory.shape, at: 9, lend: { _ in }, release: { back.withLock { $0 += 1 } })
  #expect(isTaken)
  try await settle(synth.plate, read: taken + 1)
  #expect(synth.plate.count.refused == 1 && back.withLock { $0 } == taken + 1)
  #expect(synth.plate.wants(at: 10))
}

@Test func aDimPlateIsHeardAndABlackOneIsNot() async throws {
  func level(_ light: Float, exposes: Bool) async throws -> (Float, Double) {
    let synth = Chromesthesia(), memory = Memory(.bgra8) { x, y in let c = quarters(x, y); return (c.0 * light, c.1 * light, c.2 * light) }
    synth.plate.exposes = exposes
    synth.play()
    #expect(synth.plate.push(memory, at: 0))
    try await settle(synth.plate, read: 1)
    return (loudest(hear(synth, 2)), synth.plate.count.exposure)
  }
  let dim = try await level(0.25, exposes: true), bright = try await level(1, exposes: true), plain = try await level(0.25, exposes: false), black = try await level(0.01, exposes: true)
  #expect(dim.1 > 3 && bright.1 == 1 && plain.1 == 1 && black.1 == 4)
  #expect(dim.0 > 0.5 * bright.0 && plain.0 < 0.5 * dim.0, "\(dim) \(bright) \(plain)")
  #expect(black.0 < 0.001)
}

/// "Passers-By" plays only what moves. A plate that stands still is silent, and one where a bright patch goes by is not.
@Test(arguments: [true, false]) func aPatchPlaysWhatMovesOnThePlate(moves: Bool) async throws {
  let synth = Chromesthesia(), id = try #require(Patch.shipped.first { $0.name == "Passers-By" }?.id), trouble = synth.take(["do": "patch", "id": id])
  #expect(trouble == nil)
  synth.play()
  var most: Float = 0
  for k in 0..<45 {
    let left = moves ? k * 7 : 150, plate = Memory(.bgra8, width: 320, height: 180) { x, _ in x >= left && x < left + 40 ? (1, 0.8, 0.5) : (0.3, 0.2, 0.2) }
    #expect(synth.plate.push(plate, at: Double(k) / 15))
    try await settle(synth.plate, read: k + 1)
    most = max(most, loudest(hear(synth, 1.0 / 15)))
  }
  #expect(moves ? most > 0.01 : most == 0, "\(most)")
}

@Test func theStepsKeepToTheBeat() async throws {
  let stepped = try #require(Patch.shipped.first { $0.fields["isSequencerEnabled"] as? Bool == true })
  /// When the points move, in beats.
  func steps(_ tell: (Chromesthesia) -> Void) async throws -> [Double] {
    let synth = Chromesthesia(), memory = Memory(.bgra8, quarters)
    #expect(synth.take(["do": "patch", "id": stepped.id]) == nil)
    synth.play()
    #expect(synth.plate.push(memory, at: 0))
    try await settle(synth.plate, read: 1)
    tell(synth)
    var last: [ScanPoint] = [], found: [Double] = [], time = 1000.0
    for _ in 0..<3000 {
      _ = hear(synth, 0.001, from: time, frames: 48)
      time += 0.001
      if synth.points.map(\.x) != last.map(\.x) { found.append((time - 1000) * 100 / 60) }
      last = synth.points
    }
    return found
  }
  let led = try await steps { $0.beat.set(tempo: 100, beat: 40, at: 1000) }
  #expect(led.count > 15)
  #expect(led.dropFirst().allSatisfy { abs(($0 * 4).rounded() - $0 * 4) < 0.02 }, "each step is on a sixteenth of the beat")
  let alone = try await steps { $0.beat.set(tempo: 100, beat: 40, at: 1000); $0.beat.clear() }
  #expect(alone.dropFirst().contains { abs(($0 * 4).rounded() - $0 * 4) > 0.1 }, "without a beat it keeps its own")
}

@Test func whatIsSavedComesBack() throws {
  let synth = Chromesthesia(), names = try #require(Chromesthesia.layout["controls"] as? [[String: Any]])
  func address(_ name: String) throws -> UInt64 { try #require(names.first { $0["name"] as? String == name }?["address"] as? UInt64) }
  #expect(synth.take(["do": "patch", "id": Patch.shipped[7].id]) == nil)
  #expect(synth.take(["do": "drone", "id": Drone.shipped[2].id]) == nil)
  #expect(synth.take(["do": "set", "address": try address("Volume"), "value": 0.31]) == nil)
  #expect(synth.take(["do": "set", "address": try address("Size"), "value": 99]) == nil)
  #expect(synth.take(["do": "formula", "axis": 0, "text": "w * i / n"]) == nil)
  let data = try #require(synth.saved), other = Chromesthesia(saved: data)
  #expect(try JSONSerialization.data(withJSONObject: other.state, options: .sortedKeys) == JSONSerialization.data(withJSONObject: synth.state, options: .sortedKeys))
  #expect(other.state["name"] as? String == Patch.shipped[7].name)
  #expect(other.state["drone"] as? String == Drone.shipped[2].id)
  let values = try #require(other.state["values"] as? [String: [String: Any]])
  #expect(values["\(try address("Volume"))"]?["value"] as? Double == 0.31)
  #expect(values["\(try address("Size"))"]?["value"] as? Double == 3, "held to its range")
  #expect(!other.restore(Data("{}".utf8)))
  #expect(other.restore(data))
}

@Test func thePanelIsJSONAndSaysWhatIsWrong() throws {
  let synth = Chromesthesia()
  #expect(JSONSerialization.isValidJSONObject(Chromesthesia.layout) && JSONSerialization.isValidJSONObject(synth.state))
  #expect((Chromesthesia.layout["patches"] as? [Any])?.count == Patch.shipped.count)
  for wrong in [[:], ["do": "patch", "id": "none"], ["do": "drone"], ["do": "set", "address": 1, "value": 2], ["do": "set", "address": 255], ["do": "formula", "axis": 0, "text": "nonsense("], ["do": "open", "text": "hello"], ["do": "open", "text": "{}"]] as [[String: Any]] {
    #expect(synth.take(wrong) != nil, "\(wrong)")
  }
  // A patch comes over from the app or the website, as its link or its file.
  let patch = Patch.shipped[3], link = try #require(PatchFile(patch).link()?.absoluteString)
  #expect(synth.take(["do": "open", "text": "Try this: \(link)"]) == nil)
  #expect(synth.state["name"] as? String == patch.name)
  let file = try PatchFile(Patch.shipped[4]).data()
  #expect(synth.take(["do": "open", "text": String(decoding: file, as: UTF8.self)]) == nil)
  #expect(synth.state["name"] as? String == Patch.shipped[4].name)
  #expect(synth.take(["do": "play"]) == nil && synth.isPlaying)
  #expect(synth.take(["do": "stop"]) == nil && !synth.isPlaying)
}

/// An app packed by hand has the kit's files in its Resources, where `Bundle.module` does not look.
@Test func thePatchesAreFoundInAPackedApp() throws {
  let resources = FileManager.default.temporaryDirectory.appendingPathComponent("packed-\(UUID().uuidString)")
  defer { try? FileManager.default.removeItem(at: resources) }
  #expect(packedFiles(in: resources) == nil && packedFiles(in: nil) == nil)
  let bundle = resources.appendingPathComponent("ChromaKit_ChromaKit.bundle")
  try FileManager.default.createDirectory(at: resources, withIntermediateDirectories: true)
  try FileManager.default.copyItem(at: kitFiles.bundleURL, to: bundle)
  let packed = try #require(packedFiles(in: resources)?.url(forResource: "patches", withExtension: "json"))
  #expect(packed.path.hasPrefix(resources.path))
}

#if canImport(IOSurface)
import IOSurface

/// ChromaGlass's own surfaces: 'BGRA', and 'RGhA' for a bright screen.
@Test(arguments: [(0x4247_5241, 4), (0x5247_6841, 8)]) func aSurfaceIsReadAsItsMemoryIs(format: Int, each: Int) async throws {
  let memory = Memory(each == 4 ? .bgra8 : .rgbaHalf, quarters), synth = Chromesthesia()
  let shape: [CFString: Any] = [kIOSurfaceWidth: memory.shape.width, kIOSurfaceHeight: memory.shape.height, kIOSurfaceBytesPerElement: each,
    kIOSurfaceBytesPerRow: memory.shape.row, kIOSurfacePixelFormat: format]
  let surface = try #require(IOSurfaceCreate(shape as CFDictionary)), row = IOSurfaceGetBytesPerRow(surface)
  IOSurfaceLock(surface, [], nil)
  for y in 0..<memory.shape.height { (IOSurfaceGetBaseAddress(surface) + y * row).copyMemory(from: memory.bytes + y * memory.shape.row, byteCount: memory.shape.width * each) }
  IOSurfaceUnlock(surface, [], nil)
  synth.play()
  #expect(synth.plate.push(surface, isP3: false, at: 1) {})
  try await settle(synth.plate, read: 1)
  let read = synth.plate.count
  #expect(read.read == 1 && read.refused == 0)
  let same = Chromesthesia()
  same.play()
  #expect(same.plate.push(memory, at: 1))
  try await settle(same.plate, read: 1)
  #expect(hear(synth, 1) == hear(same, 1), "the same sound as from plain memory")
}
#endif
