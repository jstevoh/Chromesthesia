import Foundation
import Testing
@testable import ChromaKit

// What is seen, but for what needs Core Graphics (ArtTests.swift): this runs on Linux too.

@Test func readsAndWritesALook() throws {
  let fields: [String: Any] = ["visualPalette": ["#FF0080", "#00ff80"], "visualPaletteName": "Mine", "visualColorMode": "auto", "visualBackgroundFilter": "high-contrast", "isVisualsEvolving": true, "visualsEvolutionAmount": 0.6]
  let look = try #require(Look(fields: fields))
  #expect(look.palette.map(\.hex) == ["#ff0080", "#00ff80"] && look.isAuto && look.filter.name == "Noir" && look.drifts && look.drift == 0.6)
  #expect(Look(fields: look.fields) == look)
  // The shipped patches are sounds: the picture keeps its colours when one is chosen.
  #expect(Patch.shipped.allSatisfy { Look(fields: $0.fields) == nil })
  // What makes no sense is where a look starts.
  let odd = try #require(Look(fields: ["visualPalette": ["red"], "visualBackgroundFilter": "url(#spy)", "visualsEvolutionAmount": 7]))
  #expect(odd.palette == Look().palette && odd.filter == .plain && odd.drift == 1)
}

@Test func offersWhatTheWebDoes() {
  #expect(Look.offered.palettes.count == 6 && Look.offered.pictures.count == 8 && PictureFilter.all.count == 6)
  #expect(Look.offered.palettes.allSatisfy { $0.colours.count == 3 } && Look.offered.pictures.values.allSatisfy { $0.count == 3 } && Look.offered.start.count == 3)
  #expect(PictureFilter.plain.shown(RGB(0.2, 0.5, 0.9)) == RGB(0.2, 0.5, 0.9), "Clean is the picture as it is")
}

/// Held to what Chromium makes of the same steps in CSS, in 255ths. Dreamy's bit of sepia is made
/// of a tint that never lightens, so all of it is as much darker as white would have come out too light.
@Test func filtersAsCSSDoes() throws {
  let made: [(String, [Double], [Double], Double)] = [
    ("trippy", [200, 120, 60], [125, 155, 0], 1), ("trippy", [70, 110, 190], [172, 71, 255], 1), ("trippy", [140, 140, 140], [140, 140, 140], 1),
    ("high-contrast", [200, 120, 60], [159, 107, 69], 1), ("high-contrast", [70, 110, 190], [59, 84, 136], 1), ("high-contrast", [140, 140, 140], [125, 125, 125], 1),
    ("lens-flare", [200, 120, 60], [222, 116, 37], 1), ("lens-flare", [70, 110, 190], [56, 109, 214], 1), ("lens-flare", [140, 140, 140], [141, 141, 141], 1),
    ("dreamy", [200, 120, 60], [207, 127, 62], 1.07), ("dreamy", [70, 110, 190], [80, 115, 186], 1.07), ("dreamy", [140, 140, 140], [150, 146, 138], 1.07),
  ]
  for (id, from, css, lighter) in made {
    let shown = try #require(PictureFilter.all.first { $0.id == id }).shown(RGB(from[0] / 255, from[1] / 255, from[2] / 255))
    let off = zip([shown.red, shown.green, shown.blue], css).map { abs($0 * 255 - $1 / lighter) }.max()!
    #expect(off <= (id == "dreamy" ? 6 : 2), "\(id) makes \(shown) of \(from), not \(css): \(off) off")
  }
}

@Test func drifts() {
  struct Dice: RandomNumberGenerator { // the same on every run (SplitMix64)
    var state: UInt64
    mutating func next() -> UInt64 {
      state &+= 0x9E37_79B9_7F4A_7C15
      var z = state
      z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
      z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
      return z ^ (z >> 31)
    }
  }
  func parts(_ look: Look) -> [Double] { look.palette.flatMap { [$0.red, $0.green, $0.blue] } }
  var dice = Dice(state: 7), look = Look(), filters: Set<String> = []
  look.drift = 1
  for _ in 0..<400 {
    let before = look
    look.driftOn(by: &dice)
    let old = parts(before), new = parts(look), jump = zip(old, new).map { abs($0 - $1) }.max()!
    #expect(jump < 5.001 / 255, "a jump")
    #expect(new.allSatisfy { (0...1).contains($0) })
    filters.insert(look.filter.id)
  }
  #expect(look.palette != Look().palette && filters.count > 3)
  var still = Look()
  still.isAuto = true
  still.drift = 0
  let before = still
  still.driftOn(by: &dice)
  #expect(still == before)
}

private let space = CGSize(width: 400, height: 800)
private func seen(_ x: Double, _ y: Double, _ hertz: Double?, under: RGB? = nil) -> ScanPoint { ScanPoint(id: 0, x: x, y: y, hertz: hertz, under: under) }

@Test func drawsPointsInTheirColours() {
  var art = PointArt(), style = PointStyle(Look(palette: [RGB(1, 0, 0), RGB(0, 1, 0)]))
  style.calm = true
  let points = [seen(0.5, 0.5, 440), seen(0.25, 0.25, 220), seen(1.5, -2, nil), seen(0.75, 0.75, 330)]
  func glows() -> [RGB] { art.marks(points, in: space, at: 0, style).compactMap { if case .glow = $0.shape { $0.colour } else { nil } } }
  #expect(glows() == [RGB(1, 0, 0), RGB(0, 1, 0), RGB(0, 1, 0)], "one colour after the other, the quiet point's too")
  // A point past the edge waits at the edge.
  let rings = art.marks(points, in: space, at: 0, style).compactMap { if case .ring(let at, _, _) = $0.shape, $0.colour == .white { at } else { nil } }
  #expect(rings == [CGPoint(x: 400, y: 0)])
  style.isAuto = true
  let auto = [seen(0.5, 0.5, 440, under: RGB(1, 0.75, 0))]
  #expect(art.marks(auto, in: space, at: 0, style).contains { $0.colour == RGB(0, 0.25, 1) }, "the opposite of the orange under it")
  style.points = false
  #expect(art.marks(points, in: space, at: 0, style).isEmpty)
}

@Test func trailsFadeAndGo() {
  var art = PointArt(), style = PointStyle()
  style.lines = false
  /// How strong the trail is at a place, a while after the point has left it for another.
  func left(after seconds: Double) -> Double {
    art = PointArt()
    _ = art.marks([seen(0.1, 0.1, 440)], in: space, at: 10, style)
    return art.marks([seen(0.9, 0.9, 440)], in: space, at: 10 + seconds, style).reduce(0) { sum, mark in
      if case .dots(let at, _) = mark.shape, at.contains(CGPoint(x: 40, y: 80)) { sum + mark.alpha } else { sum }
    }
  }
  let soon = left(after: 0.05), later = left(after: 0.21)
  #expect(soon > 0.3 && abs(later / soon - 0.368) < 0.01, "\(soon), then \(later)")
  #expect(left(after: 0.5) == 0)
  // However long it plays, no more is drawn: on the web the trails once covered the whole picture.
  var most = 0
  for n in 0..<3000 {
    let time = Double(n) / 60, y = 0.5 + 0.4 * sin(time), points = (0..<16).map { seen(Double($0) / 16, y, 440) }
    most = max(most, art.marks(points, in: space, at: 20 + time, style).count)
  }
  #expect(most < 16 * 4 + 16 * 3, "\(most) marks")
  style.calm = true
  let calm = art.marks([seen(0.5, 0.5, 440)], in: space, at: 100, style)
  #expect(calm == art.marks([seen(0.5, 0.5, 440)], in: space, at: 101.3, style), "nothing beats or turns for someone who asked for less motion")
}
