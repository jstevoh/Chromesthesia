import XCTest

/// Opens the app as a person does, and keeps a picture of each screen for the pull request.
@MainActor
final class PlayTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launch()
    // Until it has opened. GitHub's Intel Mac has taken over two minutes, nearly all of it the
    // simulator loading the system's libraries before the app's own code runs.
    if !app.buttons["play"].waitForExistence(timeout: 180) {
      keep("0-did-not-open")
      XCTFail("the app did not open")
    }
  }

  override func tearDown() async throws {
    // Not hasSucceeded, which is still false here in a test that passes.
    if (testRun?.totalFailureCount ?? 0) > 0 { keep("6-failed-\(name.filter(\.isLetter))") }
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
    XCTAssertTrue(app.buttons["Stop"].waitForExistence(timeout: 5), "Play did not answer")
    let sounds = expectation(for: NSPredicate(format: "label == 'Stop' AND NOT (value == 'Waiting for the speakers')"), evaluatedWith: play)
    wait(for: [sounds], timeout: 60) // the sound has started
    sleep(2)
    keep("2-plays")
    app.buttons["Stop"].tap()
    XCTAssertTrue(app.buttons["Play"].waitForExistence(timeout: 5))
  }

  /// The system's audio service can be slow. The screen must not wait for it, neither while the app
  /// opens nor on Play. It once did, and the app crashed.
  func testAnswersWhileTheSpeakersAreSlow() {
    app.terminate()
    app.launchArguments = ["-speakersWait", "90"]
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180), "the app did not open")
    let began = Date()
    app.buttons["play"].tap()
    XCTAssertTrue(app.buttons["Stop"].waitForExistence(timeout: 60), "Play did not answer")
    XCTAssertEqual(app.buttons["play"].value as? String, "Waiting for the speakers", "the speakers were not slow, so this measures nothing")
    app.buttons["patches"].tap()
    XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 60), "the list did not open")
    let took = Date().timeIntervalSince(began)
    print("with speakers 90 s late, Play and the list answered in \(String(format: "%.1f", took)) s")
    XCTAssertLessThan(took, 90, "the screen waited for the speakers")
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
