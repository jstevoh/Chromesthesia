import XCTest

/// Opens the app as a person does, and keeps a picture of each screen for the pull request.
@MainActor
final class PlayTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launch()
  }

  private func keep(_ name: String) {
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }

  func testPlaysAndStops() {
    let play = app.buttons["play"]
    XCTAssertTrue(play.waitForExistence(timeout: 20))
    XCTAssertEqual(play.label, "Play")
    keep("1-opens")
    play.tap()
    XCTAssertTrue(app.buttons["Stop"].waitForExistence(timeout: 5), "the sound did not start")
    sleep(2)
    keep("2-plays")
    app.buttons["Stop"].tap()
    XCTAssertTrue(app.buttons["Play"].waitForExistence(timeout: 5))
  }

  func testChoosesAPatchAndAPicture() {
    app.buttons["play"].tap()
    app.buttons["patches"].tap()
    let patch = app.staticTexts["Solar Flare"] // the seventh: far enough to scroll, and each swipe takes seconds in a simulator
    for _ in 0..<8 where !patch.isHittable { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(patch.isHittable, "the patch is not in the list")
    keep("3-patches")
    patch.tap()
    app.buttons["Done"].tap()
    XCTAssertTrue(app.buttons["Patch: Solar Flare"].waitForExistence(timeout: 5))
    app.buttons["picture"].tap()
    app.buttons["Night City"].tap()
    sleep(2)
    keep("4-another-picture")
  }

  func testMovesAControl() {
    app.buttons["play"].tap()
    let volume = app.sliders["volume"]
    if !volume.exists { app.buttons["sound"].tap() } // open from the start on a wide screen
    XCTAssertTrue(volume.waitForExistence(timeout: 5))
    let before = volume.value as? String
    volume.adjust(toNormalizedSliderPosition: 0.8)
    XCTAssertNotEqual(volume.value as? String, before)
    sleep(1)
    keep("5-sound")
  }
}
