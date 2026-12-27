import XCTest

/// A trial, not for main: does the app ever stand still at the Scan page? Once the store pictures' scene 6 showed
/// nothing for 8 minutes, and once a test stood still for 37 minutes on its way to "Save This Path".
@MainActor
final class StickTests: XCTestCase {
  func testOpensTheScanPage() {
    let app = XCUIApplication()
    app.launchArguments = ["--first-visit", "--no-recordings-yet", "-hasPlayed", "YES", "-storeScene", "6"]
    app.launch()
    let make = app.buttons["make-path"], list = app.collectionViews.firstMatch, save = app.buttons["save-path"]
    XCTAssertTrue(make.waitForExistence(timeout: 120), "the Scan page did not come")
    make.tap()
    XCTAssertTrue(app.descendants(matching: .any)["path-shape"].firstMatch.waitForExistence(timeout: 60), "the maker has no controls")
    for _ in 0..<8 where !save.isHittable { list.swipeUp(velocity: .slow) }
    XCTAssertTrue(save.isHittable, "Save This Path is out of reach")
    save.tap()
    XCTAssertTrue(app.alerts.buttons["Cancel"].waitForExistence(timeout: 60), "nothing asked for a name")
    app.alerts.buttons["Cancel"].tap()
    for _ in 0..<4 { list.swipeUp(velocity: .slow) }
    for _ in 0..<4 { list.swipeDown(velocity: .slow) }
    XCTAssertTrue(app.buttons["sheet-play"].waitForExistence(timeout: 60), "the controls are gone")
  }
}
