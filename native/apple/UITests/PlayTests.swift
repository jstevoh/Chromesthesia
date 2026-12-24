import XCTest

/// Opens the app as a person does, and keeps a picture of each screen for the pull request.
@MainActor
final class PlayTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launchArguments = ["--measure-video"] // a line of numbers in a video's bar, for testPlaysAVideo
    app.launch()
    // Until it has opened. That took over 20 s once, on GitHub's Intel Mac.
    if !app.buttons["play"].waitForExistence(timeout: 60) {
      keep("0-did-not-open")
      XCTFail("the app did not open")
    }
  }

  override func tearDown() async throws {
    if testRun?.hasSucceeded == false { keep("6-failed-\(name.filter(\.isLetter))") }
  }

  private func keep(_ name: String) {
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }

  func testPlaysAndStops() {
    let play = app.buttons["play"]
    XCTAssertEqual(play.label, "Play")
    keep("1-opens")
    play.tap()
    XCTAssertTrue(app.buttons["Stop"].waitForExistence(timeout: 5), "the sound did not start")
    let points = app.staticTexts["points-drawn"]
    XCTAssertTrue(points.waitForExistence(timeout: 10))
    let first = points.label
    sleep(4)
    let told = points.label
    keep("2-plays")
    print("points: \(first) | \(told)")
    XCTAssertGreaterThan(number("drawn", in: told) - number("drawn", in: first), 20, "the points stand still on the screen: \(first) | \(told)")
    app.buttons["Stop"].tap()
    XCTAssertTrue(app.buttons["Play"].waitForExistence(timeout: 5))
  }

  // The long waits are for GitHub's busy Macs: one look at this list has taken a simulator there 34 s.
  func testChoosesAPatchAndAPicture() {
    app.buttons["play"].tap()
    app.buttons["patches"].tap()
    let patch = app.staticTexts["Crystal Lattice"] // the eighth: far enough to scroll, and each swipe takes seconds in a simulator
    // The list first: asked while it still opens, the row is out of reach, and a needless swipe follows.
    XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 60), "the list did not open")
    let inReach = expectation(for: NSPredicate(format: "hittable == true"), evaluatedWith: app.buttons["Done"])
    wait(for: [inReach], timeout: 60)
    for _ in 0..<8 where !patch.isHittable { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(patch.isHittable, "the patch is not in the list")
    keep("3-patches")
    patch.tap()
    let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Crystal Lattice'")).firstMatch
    let chosen = expectation(for: NSPredicate(format: "selected == true"), evaluatedWith: row)
    wait(for: [chosen], timeout: 60)
    app.buttons["Done"].tap()
    XCTAssertTrue(app.buttons["Patch: Crystal Lattice"].waitForExistence(timeout: 5))
    app.buttons["picture"].tap()
    app.buttons["Night City"].tap()
    sleep(2)
    keep("4-another-picture")
  }

  func testPlaysAVideo() {
    app.buttons["picture"].tap()
    app.buttons["Koi Pond"].tap()
    let place = app.sliders["movie-place"]
    XCTAssertTrue(place.waitForExistence(timeout: 20), "the video did not open")
    XCTAssertLessThanOrEqual(place.frame.maxY, app.buttons["play"].frame.minY, "the video's bar lies over the bar with Play")
    let start = place.value as? String ?? ""
    XCTAssertTrue(start.hasPrefix("0:00"), "it moves before Play: \(start)")
    app.buttons["play"].tap()
    let moves = expectation(for: NSPredicate(format: "value != %@", start), evaluatedWith: place)
    wait(for: [moves], timeout: 15)
    let pace = app.staticTexts["movie-pace"]
    pace.tap() // counts from here: the first moment after Play is not what is measured
    sleep(1)
    let first = pace.label
    sleep(4)
    let told = pace.label
    print("video pace: \(first) | \(told)")
    keep("7-video")
    XCTAssertLessThan(number("behind", in: told), 0.25, "the points play an old frame: \(told)")
    let drawn = number("drawn", in: told) - number("drawn", in: first)
    XCTAssertGreaterThan(drawn, 20, "the points stand still on the screen: \(first) | \(told)") // in 4 s or more
    // First Light's points are at h/2 + sin(t * 0.9 + i * 0.55) * 0.3 h, and t gains 0.36 a second:
    // where the first two are tells how long the engine has played.
    func played(_ words: String) -> Double {
      let y = words.split(separator: " ").suffix(2).compactMap { Double($0) }.map { ($0 - 0.5) / 0.3 }
      return atan2(y[0], (y[1] - y[0] * cos(0.55)) / sin(0.55)) / (0.9 * 0.36)
    }
    let turn = 2 * Double.pi / (0.9 * 0.36), length = 12.0
    let sound = (played(told) - played(first) + turn).truncatingRemainder(dividingBy: turn)
    let video = (number("video", in: told) - number("video", in: first) + length).truncatingRemainder(dividingBy: length)
    XCTAssertEqual(sound, video, accuracy: 0.4, "the sound played \(sound) s while the video played \(video) s")
    app.buttons["Stop"].tap()
    XCTAssertTrue(app.buttons["Play"].waitForExistence(timeout: 5))
    sleep(1)
    let stopped = place.value as? String
    sleep(3)
    XCTAssertEqual(place.value as? String, stopped, "it goes on after Stop")
    // A simulator has no camera, so what is tried is that the app says so and keeps its picture.
    app.buttons["picture"].tap()
    app.buttons["Use the Camera"].tap()
    XCTAssertTrue(app.staticTexts["There is no camera on this device."].waitForExistence(timeout: 10))
    XCTAssertTrue(place.exists, "the video is gone")
    keep("8-no-camera")
  }

  /// The number after a word in the app's line of measures.
  private func number(_ name: String, in words: String) -> Double {
    let all = words.split(separator: " ")
    return all.firstIndex { $0 == name }.flatMap { Double(all[$0 + 1]) } ?? .infinity
  }

  func testMovesAControl() {
    app.buttons["play"].tap()
    let volume = app.sliders["volume"]
    let isWide = volume.exists // open from the start on a wide screen
    if !isWide { app.buttons["sound"].tap() }
    XCTAssertTrue(volume.waitForExistence(timeout: 5))
    let stage = app.descendants(matching: .any)["stage"].firstMatch
    if isWide { XCTAssertLessThanOrEqual(stage.frame.maxX, volume.frame.minX, "the controls lie over the picture") }
    let before = volume.value as? String ?? ""
    // As a finger does it, over a second or two, from the thumb (at half) to the end. XCUITest's own
    // adjust() is over in 0.14 s, and a busy Mac's simulator missed most of that, or all of it.
    let thumb = volume.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    let end = volume.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5))
    thumb.press(forDuration: 0.3, thenDragTo: end, withVelocity: 80, thenHoldForDuration: 0.5)
    let moved = expectation(for: NSPredicate(format: "value != %@", before), evaluatedWith: volume)
    wait(for: [moved], timeout: 10) // a slow Mac's simulator shows it a moment later
    sleep(1)
    keep("5-sound")
    if !isWide { // the sheet covers the bar, so Stop is on the sheet too
      app.buttons["sheet-play"].tap()
      let stopped = expectation(for: NSPredicate(format: "label == 'Play'"), evaluatedWith: app.buttons["sheet-play"])
      wait(for: [stopped], timeout: 10)
    }
  }
}
