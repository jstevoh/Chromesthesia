import CoreGraphics
import CoreVideo
import Foundation
import Testing
@testable import ChromaKit

// What Core Graphics draws of the look: our own pictures, and a film's filter and trails.

private struct Drawn: Decodable {
  let figure: String, seed: Int, colours: [Double]
  /// What the web draws from the same chances (scripts/native-art-check.mjs).
  static func web() throws -> [Drawn] {
    var root = URL(filePath: #filePath)
    for _ in 0..<6 { root.deleteLastPathComponent() }
    return try JSONDecoder().decode([Drawn].self, from: Data(contentsOf: root.appending(path: "scripts/fixtures/native-art.json")))
  }
}
/// The web's chances from a seed.
private func chances(_ seed: Int) -> () -> Double {
  var s = seed
  return { s = s * 16807 % 2147483647; return Double(s) / 2147483647 }
}
/// An image as 16 by 16 colours, rows from the top, as the fixture has them.
private func small(_ image: CGImage) throws -> [Double] {
  let w = image.width, cell = w / 16
  let context = try #require(CGContext(data: nil, width: w, height: w, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
  context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: w))
  let bytes = try #require(context.data).assumingMemoryBound(to: UInt8.self)
  var sums = [Double](repeating: 0, count: 16 * 16 * 3)
  sums.withUnsafeMutableBufferPointer { sums in
    for y in 0..<w { for x in 0..<w { for k in 0..<3 { sums[(y / cell * 16 + x / cell) * 3 + k] += Double(bytes[(y * w + x) * 4 + k]) } } }
  }
  return sums.map { $0 / Double(cell * cell) }
}
private func apart(_ a: [Double], _ b: [Double]) -> Double { zip(a, b).reduce(0) { $0 + abs($1.0 - $1.1) } / Double(a.count) }

@Test func makesTheWebsPictures() throws {
  let web = try Drawn.web()
  #expect(Set(web.map(\.figure)).count == 6)
  for one in web {
    let far = apart(try small(try #require(GeneratedArt.draw(size: 512, by: chances(one.seed)))), one.colours)
    print("\(one.figure) \(one.seed): \(far) of 255 from the web's")
    #expect(far < 3, "\(one.figure) from \(one.seed) is another picture than the web's: \(far) of 255")
  }
  // Larger it is the same picture, and each one is a new one.
  let first = try #require(web.first)
  #expect(apart(try small(try #require(GeneratedArt.draw(size: 1024, by: chances(first.seed)))), first.colours) < 4)
  #expect(apart(try small(try #require(GeneratedArt.draw(size: 256))), try small(try #require(GeneratedArt.draw(size: 256)))) > 3)
}

/// A film's picture at some places, blue, green and red as it is kept.
private func shown(_ art: FilmArt, _ places: [(Int, Int)], points: [ScanPoint] = [], at seconds: [Double] = [0]) throws -> [RGB] {
  var made: CVPixelBuffer?, trails = PointArt()
  CVPixelBufferCreate(nil, art.width, art.height, kCVPixelFormatType_32BGRA, nil, &made)
  let buffer = try #require(made)
  for (nth, time) in seconds.enumerated() { art.draw(nth == 0 ? points : [], at: time, trails: &trails, into: buffer) }
  CVPixelBufferLockBaseAddress(buffer, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
  let base = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self), row = CVPixelBufferGetBytesPerRow(buffer)
  return places.map { x, y in let at = y * row + x * 4; return RGB(Double(base[at + 2]) / 255, Double(base[at + 1]) / 255, Double(base[at]) / 255) }
}
private func isLike(_ a: RGB, _ b: RGB, _ off: Double) -> Bool { max(abs(a.red - b.red), abs(a.green - b.green), abs(a.blue - b.blue)) <= off / 255 }

@Test func aFilmHasItsFilter() throws {
  let middles = [(100, 50), (300, 50), (100, 150), (300, 150)], colours = [RGB(1, 0, 0), RGB(0, 1, 0), RGB(0, 0.5, 1), RGB.white]
  for filter in PictureFilter.all {
    let seen = try shown(try #require(FilmArt(quarters(blueGreen: 0.5), width: 400, height: 200, filter: filter)), middles)
    for (one, colour) in zip(seen, colours) { #expect(isLike(one, filter.shown(colour), 2), "\(filter.name) shows \(colour) as \(one), not \(filter.shown(colour))") }
  }
  // Soft Focus: beside the edge of red and green both are there, and without it only one.
  func edge(_ id: String) throws -> RGB { try shown(try #require(FilmArt(quarters(width: 1200, height: 1200), width: 1206, height: 1206, filter: PictureFilter.all.first { $0.id == id }!)), [(598, 300)])[0] }
  #expect(try edge("none") == RGB(1, 0, 0))
  let soft = try edge("subtle-blur")
  #expect(soft.green > 0.05 && soft.green < 0.5 && soft.red > 0.5, "\(soft)")
}

@Test func aFilmHasTheColoursOfThePoints() throws {
  var style = PointStyle(Look(palette: [RGB(1, 0, 1)]))
  (style.lines, style.names) = (false, false)
  let art = FilmArt(blackWidth: 402, height: 402, style: style), point = [ScanPoint(id: 0, x: 0.5, y: 0.5, hertz: 440)]
  let glow = try shown(art, [(201, 201), (201, 190)], points: point)
  #expect(glow[0] == .white && glow[1].red > 0.3 && glow[1].green < 0.02 && glow[1].red == glow[1].blue, "\(glow)")
  style.points = false
  #expect(try shown(FilmArt(blackWidth: 402, height: 402, style: style), [(201, 201)], points: point) == [.black])
}
