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
