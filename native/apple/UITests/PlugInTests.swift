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
    // Its picture is full of colour, and an empty window black or white. The simulator may take its time to draw it.
    var colourful = 0.0
    for _ in 0..<20 {
      sleep(3)
      colourful = try colours()
      if colourful > 0.1 { break }
    }
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = "23-plug-in"
    picture.lifetime = .keepAlways
    add(picture)
    XCTAssertGreaterThan(colourful, 0.1, "its window shows no picture")
  }

  private func number(_ name: String, in words: String) -> Double {
    let parts = words.split(whereSeparator: { " ,:".contains($0) })
    return parts.firstIndex { $0 == name }.flatMap { $0 + 1 < parts.count ? Double(parts[$0 + 1]) : nil } ?? -1
  }

  /// The share of the screen that has a strong colour.
  private func colours() throws -> Double {
    let shot = XCUIScreen.main.screenshot().pngRepresentation, width = 90, height = 90
    let source = try XCTUnwrap(CGImageSourceCreateWithData(shot as CFData, nil)), screen = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil))
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    let space = try XCTUnwrap(CGColorSpace(name: CGColorSpace.sRGB))
    try pixels.withUnsafeMutableBytes { place in
      let context = try XCTUnwrap(CGContext(data: place.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
      context.draw(screen, in: CGRect(x: 0, y: 0, width: width, height: height))
    }
    let count = stride(from: 0, to: pixels.count, by: 4).filter { let rgb = pixels[$0..<($0 + 3)]; return Int(rgb.max() ?? 0) - Int(rgb.min() ?? 0) > 80 }.count
    return Double(count) / Double(width * height)
  }
}
