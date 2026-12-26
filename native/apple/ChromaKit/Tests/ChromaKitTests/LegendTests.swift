import Foundation
import Testing
@testable import ChromaKit

// Held to what the web's legend answers, which scripts/native-legend-check.mjs keeps in a fixture. Runs on Linux too.

private struct Web: Decodable {
  struct Circle: Decodable { let wheel: String, scale: String?, root: Int, arcs: [[Double]] }
  struct Words: Decodable {
    struct Says: Decodable { let kind, trait, pitch, loud: String }
    let frequency, amplitude: [String], enabled: [Bool], pitchMode: String, pitchModSemis, freqMod, freqRange: Double, hueWheel: String, says: Says
  }
  struct Names: Decodable {
    struct Step: Decodable { let points, boxes: [[Double]?] }
    let clear: [[Double]], steps: [Step]
  }
  let arcs: [Circle], words: [Words], names: [Names]

  static func read() throws -> Web {
    var root = URL(filePath: #filePath)
    for _ in 0..<6 { root.deleteLastPathComponent() }
    return try JSONDecoder().decode(Web.self, from: Data(contentsOf: root.appending(path: "scripts/fixtures/native-legend.json")))
  }
}

@Test func drawsTheWebsColourCircles() throws {
  let all = try Web.read().arcs
  #expect(all.count == 112)
  for one in all {
    let arcs = Legend.arcs(wheel: one.wheel, scale: Legend.scale(one.scale, root: one.root), root: one.root)
    #expect(arcs.map(\.note) == one.arcs.map { Int($0[0]) }, "\(one.wheel), \(one.scale ?? "no scale") on \(one.root)")
    let off = zip(arcs, one.arcs).map { max(abs($0.from - $1[1]), abs($0.to - $1[2])) }.max() ?? 1
    #expect(off < 1e-4)
  }
}

@Test func saysWhatTheWebSays() throws {
  for one in try Web.read().words {
    let legend = Legend(frequency: one.frequency, amplitude: one.amplitude, enabled: one.enabled, pitchMode: one.pitchMode, semis: one.pitchModSemis, freqMod: one.freqMod, freqRange: one.freqRange, wheel: one.hueWheel)
    #expect(legend.kind.rawValue == one.says.kind && legend.trait == one.says.trait)
    #expect(legend.pitch == one.says.pitch && legend.loud == one.says.loud)
  }
}

@Test func putsNamesWhereTheWebDoes() throws {
  var placed = 0
  for film in try Web.read().names {
    var places = NamePlaces()
    let clear = film.clear.map { CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) }
    for step in film.steps {
      let points = step.points.enumerated().compactMap { i, p in p.map { (id: i, at: CGPoint(x: $0[0], y: $0[1]), width: $0[2]) } }
      let boxes = places.place(points, height: 18, gap: 14, in: CGRect(x: 2, y: 2, width: 386, height: 696), clear: clear)
      placed += boxes.count
      for (i, web) in step.boxes.enumerated() {
        let off = boxes[i].map { box in web.map { max(abs(box.minX - $0[0]), abs(box.minY - $0[1])) } ?? 999 } ?? (web == nil ? 0 : 999)
        #expect(off < 1e-3, "point \(i)")
      }
    }
  }
  #expect(placed == 310)
}

@Test func theEngineTellsItsLegend() throws {
  let engine = Engine(sampleRate: 48000)
  engine.load(try #require(Patch.shipped.first))
  let first = engine.legend()
  #expect(first.kind == .wheel && first.trait == "hue" && first.pitch == "Colour picks the note" && first.loud == "Brighter is louder")
  #expect(engine.colourCircle().arcs.map(\.name) == ["C", "D", "E", "G", "A"], "First Light is in C pentatonic")
  engine[.named("isScaleLocked")] = 0
  #expect(engine.colourCircle().arcs.count == 12)
  engine[.named("pitchMode")] = 1
  #expect(engine.legend().kind == .ramp)
  #expect(Parameter.named("scaleName").choices.allSatisfy { Legend.web.scales[$0] != nil }, "a scale without its steps")
}

/// With any number of points, and for the traits that only the app has.
@Test func theLegendCountsThePointsThatPlay() throws {
  let engine = Engine(sampleRate: 48000), pitch = Parameter.named("voiceMappings.frequency"), loud = Parameter.named("voiceMappings.amplitude")
  engine.load(try #require(Patch.shipped.first))
  // The first 5 follow the height and the rest the hue: most of 8 points, and not of 16 or more.
  for voice in 0..<5 { engine[pitch, voice] = Double(try #require(pitch.choices.firstIndex(of: "height"))) }
  for (count, trait) in [(8, "height"), (16, "hue"), (24, "hue"), (32, "hue")] {
    engine[.named("voiceCount")] = Double(count)
    #expect(engine.legend().trait == trait, "\(count) points")
  }
  engine[.named("pitchMode")] = 1
  for (nth, trait) in pitch.choices.enumerated() {
    for voice in 0..<16 { engine[pitch, voice] = Double(nth); engine[loud, voice] = Double(nth) }
    let legend = engine.legend()
    #expect(legend.trait == trait && !legend.pitch.isEmpty && !legend.loud.isEmpty, "no words for \(trait)")
  }
}

/// A film writes the names where the screen does: in reach, apart, and only of points that sound.
@Test func namesStandBesideTheirPoints() {
  var art = PointArt()
  let points = [ScanPoint(id: 0, x: 0.5, y: 0.5, hertz: 440), ScanPoint(id: 1, x: 0.51, y: 0.5, hertz: 220), ScanPoint(id: 2, x: 0.2, y: 0.2, hertz: nil), ScanPoint(id: 3, x: 1.4, y: 0.1, hertz: 261.63)]
  let size = CGSize(width: 400, height: 800)
  let names = art.names(points, in: size, PointStyle()) { Double($0.count) * 7 }
  #expect(names.map(\.name) == ["A4", "A3", "C4"])
  #expect(names.allSatisfy { CGRect(origin: .zero, size: size).contains($0.box) } && !names[0].box.intersects(names[1].box))
  let kept = art.names(points, in: size, clear: [CGRect(x: 0, y: 0, width: 400, height: 140)], PointStyle()) { Double($0.count) * 7 }
  #expect(kept.map(\.name) == ["A4", "A3"], "C4 has no room but where something else lies")
  var none = PointStyle()
  none.names = false
  #expect(art.names(points, in: size, none) { _ in 14 }.isEmpty)
}

@Test func hasTheNoticesOfOtherPeoplesWork() {
  #expect(OtherWork.text.contains("Copyright (C) 2011 Google Inc.") && OtherWork.text.contains("POSSIBILITY OF SUCH DAMAGE") && !OtherWork.text.contains("roadmap"))
}

/// As CSS paints oklch(0.75 0.15 h) and hsl(h 85% 60%), in 255ths.
@Test func paintsHues() {
  func off(_ made: RGB, _ css: [Double]) -> Double { zip([made.red, made.green, made.blue], css).map { abs($0 * 255 - $1) }.max()! }
  #expect(off(Legend.colour(turn: 0, isEven: false), [240, 66, 66]) < 1)
  #expect(off(Legend.colour(turn: 1.0 / 3, isEven: false), [66, 240, 66]) < 1)
  let css: [(Double, [Double])] = [(0, [249, 130, 170]), (45, [250, 140, 88]), (120, [162, 187, 64]), (240, [61, 185, 255]), (300, [189, 150, 254])]
  for (degrees, colour) in css { #expect(off(Legend.colour(turn: degrees / 360, isEven: true), colour) < 1.5, "\(degrees)") }
}
