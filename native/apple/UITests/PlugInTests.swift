import ImageIO
import XCTest

/// The plug-in on an iPhone and an iPad (roadmap 2.50), with the app itself as the host: App/PlugInCheck.swift. On a Mac
/// plug-in.sh does this, and Apple's auval, which there is none of for iOS.
@MainActor
final class PlugInTests: XCTestCase {
  private let app = XCUIApplication()

  func testAHostPlaysThePlugInAndShowsIt() throws {
    continueAfterFailure = false
    app.launchArguments = ["--first-visit", "-hasPlayed", "YES", "--host-plug-in"]
    app.launch()
    let said = app.staticTexts["plug-in-said"]
    XCTAssertTrue(said.waitForExistence(timeout: 180), "the app did not open")
    wait(for: [expectation(for: NSPredicate(format: "label BEGINSWITH 'done' OR label BEGINSWITH 'failed'"), evaluatedWith: said)], timeout: 180)
    let told = said.label
    XCTAssertTrue(told.hasPrefix("done"), told)
    XCTAssertGreaterThan(number("controls", in: told), 100, told)
    XCTAssertGreaterThan(number("presets", in: told), 40, told)
    XCTAssertEqual(number("song", in: told), 1, "a song doesn't hold it: \(told)")
    XCTAssertEqual(number("before", in: told), 0, "it sounds before a key: \(told)")
    XCTAssertGreaterThan(number("held", in: told), 0.01, "a key is not heard: \(told)")
    XCTAssertEqual(number("window", in: told), 1, "it has no window: \(told)")
    // Its picture is full of color, and an empty window black or white. The simulator may take its time to draw it.
    var colorful = 0
    for _ in 0..<20 {
      sleep(3)
      colorful = try colorfulParts()
      if colorful >= 2 { break }
    }
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = "23-plug-in"
    picture.lifetime = .keepAlways
    add(picture)
    XCTAssertGreaterThanOrEqual(colorful, 2, "its window shows no picture")
  }

  private func number(_ name: String, in words: String) -> Double {
    let parts = words.split(whereSeparator: { " ,:".contains($0) })
    return parts.firstIndex { $0 == name }.flatMap { $0 + 1 < parts.count ? Double(parts[$0 + 1]) : nil } ?? -1
  }

  /// Of the screen in ten by ten parts, how many are full of strong color. The picture alone fills any: an iPad mini has 3
  /// or more, an iPhone 7, and each 0 without it. The share of the whole screen told less: 8 % on the iPad, with its picture there.
  private func colorfulParts() throws -> Int {
    let shot = XCUIScreen.main.screenshot().pngRepresentation, width = 90, height = 90
    let source = try XCTUnwrap(CGImageSourceCreateWithData(shot as CFData, nil)), screen = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil))
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    let space = try XCTUnwrap(CGColorSpace(name: CGColorSpace.sRGB))
    try pixels.withUnsafeMutableBytes { place in
      let context = try XCTUnwrap(CGContext(data: place.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
      context.draw(screen, in: CGRect(x: 0, y: 0, width: width, height: height))
    }
    var strong = [Int](repeating: 0, count: 100)
    for y in 0..<height {
      for x in 0..<width {
        let at = (y * width + x) * 4, rgb = pixels[at..<(at + 3)]
        if Int(rgb.max() ?? 0) - Int(rgb.min() ?? 0) > 80 { strong[y / 9 * 10 + x / 9] += 1 }
      }
    }
    return strong.count { $0 > 56 } // of 81
  }
}
