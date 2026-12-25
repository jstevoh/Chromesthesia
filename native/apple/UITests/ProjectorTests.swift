import XCTest

/// The picture on another screen (roadmap 2.70). No simulator started from the command line has a second screen, so the app shows
/// the same view small, over its own picture. What a real one adds is the system's part: the scene that Projector.swift fills.
@MainActor
final class ProjectorTests: XCTestCase {
  private let app = XCUIApplication()

  func testShowsThePictureOnAnotherScreen() {
    continueAfterFailure = false
    app.launchArguments = ["--first-visit", "-hasPlayed", "YES", "--rehearse-projector"]
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180), "the app did not open")
    let stage = app.descendants(matching: .any)["stage"].firstMatch, bar = app.buttons["show-bar"], black = app.buttons["show-black"]
    XCTAssertTrue(bar.waitForExistence(timeout: 60), "the app doesn't say that a screen shows the picture")
    // The device shows the wall's part of the picture, or points would play what nobody sees under them.
    let shape = stage.frame.width / stage.frame.height
    XCTAssertEqual(shape, 256.0 / 144, accuracy: 0.02, "the device shows another part of the picture than the wall")
    XCTAssertGreaterThanOrEqual(stage.frame.minX, 0)
    app.buttons["play"].tap()
    XCTAssertTrue(app.buttons["Stop"].waitForExistence(timeout: 60), "Play did not answer")
    sleep(3)
    keep("20-projector")

    black.tap()
    wait(for: [expectation(for: NSPredicate(format: "label BEGINSWITH 'Show the picture'"), evaluatedWith: black)], timeout: 30)
    sleep(1)
    keep("21-projector-black")
    XCTAssertTrue(app.buttons["Stop"].exists, "black stopped the sound too")
    black.tap()
    wait(for: [expectation(for: NSPredicate(format: "label BEGINSWITH 'Turn '"), evaluatedWith: black)], timeout: 30)

    bar.tap()
    let done = app.buttons["show-done"], fills = app.switches["fills-screen"].firstMatch
    XCTAssertTrue(done.waitForExistence(timeout: 60), "its page did not open")
    XCTAssertEqual(fills.value as? String, "1", "a joined screen is mirrored at first")
    keep("22-projector-page")
    done.tap()
    XCTAssertTrue(done.waitForNonExistence(timeout: 30), "its page did not close")
  }

  private func keep(_ name: String) {
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }
}
