import Foundation
import Testing
@testable import ChromaKit

/// A picture with one white row, the `row`th of 128.
private func line(at row: Int, width: Int = 64) -> Pixels {
  var rgba = [UInt8](repeating: 0, count: width * 128 * 4)
  for x in 0..<width { for part in 0..<4 { rgba[(row * width + x) * 4 + part] = 255 } }
  return Pixels(width: width, height: 128, rgba: rgba)
}

@Test func readsAPictureAsAScore() throws {
  let engine = Engine(sampleRate: 48000), mode = Parameter.named("soundMode")
  engine[mode] = Double(try #require(mode.choices.firstIndex(of: "score")))
  for (key, value) in [("scoreLow", 110.0), ("scoreOctaves", 5), ("scoreTime", 4), ("isScaleLocked", 0)] { engine[.named(key)] = value }
  engine.setPicture(line(at: 30))
  #expect(engine.scan().playhead == nil, "nothing plays yet")
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 480), right = left
  for _ in 0..<100 { engine.render(left: &left, right: &right, frames: 480) }
  let scan = engine.scan(), playhead = try #require(scan.playhead)
  #expect(abs(playhead - 0.25) < 0.01, "a second of four")
  #expect(scan.points.count == 1)
  let note = try #require(scan.points.first), hertz = try #require(note.hertz)
  #expect(abs(hertz / (110 * exp2(5 * 97.0 / 127)) - 1) < 0.0005)
  #expect(abs(note.y - 30.5 / 128) < 0.001 && abs(note.x - playhead) < 0.001)
  let legend = engine.legend()
  #expect(legend.kind == .ramp && legend.trait == "height" && legend.pitch == "Higher up is higher" && legend.loud == "Brighter is louder")
  engine.setPlaying(false)
  for _ in 0..<200 { engine.render(left: &left, right: &right, frames: 480) }
  #expect(engine.scan().playhead == nil)
}

@Test func keepsTheScoreInASavedPatch() throws {
  let engine = Engine(sampleRate: 48000), first = try #require(Patch.shipped.first), mode = Parameter.named("soundMode")
  engine.load(first)
  #expect(engine[mode] == 0, "an older patch plays its points")
  let score = Double(try #require(mode.choices.firstIndex(of: "score")))
  let moved: [(String, Double)] = [("soundMode", score), ("scoreRows", 2), ("scoreLow", 80), ("scoreOctaves", 3.5), ("scoreTime", 12), ("scoreSynced", 1), ("scoreDirection", 2), ("scoreDetail", 0.8), ("scoreFade", 1.5), ("scoreWidth", 0.2)]
  for (key, value) in moved { engine[.named(key)] = value }
  let saved = engine.sound(of: first)
  #expect(saved.fields["soundMode"] as? String == "score")
  #expect(saved.fields["scoreDirection"] as? String == "both")
  #expect(saved.fields["scoreRows"] as? Int == 256)
  let other = Engine(sampleRate: 48000)
  other.load(saved)
  for (key, value) in moved { #expect(other[.named(key)] == value, "\(key)") }
  other.load(first)
  #expect(other[mode] == 0, "the next patch does not stay in the score")
}

@Test func saysHowLongASweepTakes() {
  #expect(Score.sweep(8, bpm: 120, onTheBeat: false) == "8.0 s")
  #expect(Score.sweep(30, bpm: 120, onTheBeat: false) == "30 s")
  #expect(Score.sweep(5, bpm: 90, onTheBeat: true) == "8 beats")
  #expect(Score.sweep(0.5, bpm: 60, onTheBeat: true) == "1 beat")
}

@Test func drawsTheLineAScoreIsReadBy() {
  var art = PointArt()
  let space = CGSize(width: 400, height: 200), style = PointStyle(), points = [0.2, 0.6].enumerated().map { ScanPoint(id: $0, x: 0.5, y: $1, hertz: 440) }
  /// Lines from the top to the bottom, by their colour.
  func uprights(_ marks: [PointArt.Mark]) -> [RGB] {
    marks.compactMap { if case .line(let ends, _) = $0.shape, ends == [CGPoint(x: 200, y: 0), CGPoint(x: 200, y: 200)] { $0.colour } else { nil } }
  }
  #expect(uprights(art.marks(points, in: space, at: 0, style, playhead: 0.5)) == [.black, .white])
  #expect(uprights(art.marks([], in: space, at: 0, style, playhead: 0.5)) == [.black, .white], "also where nothing sounds")
  #expect(uprights(art.marks(points, in: space, at: 0, style)).isEmpty)
  let names = art.names(points, in: space, style, playhead: 0.5) { _ in 14 }
  #expect(names.count == 2 && names.allSatisfy { $0.box.maxX <= 197 || $0.box.minX >= 203 }, "a name covers the line")
}
