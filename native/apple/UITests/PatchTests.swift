import XCTest

/// Saves, finds, stars, deletes and opens patches as a person does.
@MainActor
final class PatchTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launchArguments = ["--no-patches-yet"]
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 60), "the app did not open")
  }

  override func tearDown() async throws {
    if (testRun?.totalFailureCount ?? 0) > 0 { // hasSucceeded is still false here in a test that passes
      keep("9-failed-\(name.filter(\.isLetter))")
    }
  }

  private func keep(_ name: String) {
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }
  private func wait(_ element: XCUIElement, _ what: String, _ rule: String = "hittable == true") {
    let done = XCTNSPredicateExpectation(predicate: NSPredicate(format: rule), object: element)
    XCTAssertEqual(XCTWaiter().wait(for: [done], timeout: 60), .completed, what)
  }
  private func openList() {
    app.buttons["patches"].tap()
    wait(app.buttons["Done"], "the list did not open")
  }
  private func row(_ name: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch }

  func testSavesAPatchAndFindsItAgain() {
    openList()
    app.buttons["save"].tap()
    let field = app.alerts.textFields.firstMatch
    wait(field, "nothing asked for a name")
    field.typeText("Slow Lake")
    app.alerts.buttons["Save"].tap()
    wait(app.staticTexts["said"], "it did not say that it saved", "label CONTAINS 'Slow Lake'")
    app.buttons["Yours"].tap()
    wait(row("Slow Lake"), "the saved patch is not in the list")
    XCTAssertTrue(row("Slow Lake").isSelected, "the saved patch is not the one shown as playing")
    app.buttons["Favourite Slow Lake"].tap()
    keep("7-your-patches")

    // Closed and opened again: it is still there, with its star.
    app.terminate()
    app.launchArguments = []
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 60), "the app did not open again")
    openList()
    app.buttons["Favourites"].tap()
    wait(row("Slow Lake"), "the patch or its star was forgotten")
    app.buttons["More for Slow Lake"].tap()
    wait(app.buttons["Delete"], "no menu for the patch")
    app.buttons["Delete"].tap()
    wait(app.buttons["Undo"], "nothing to undo with")
    XCTAssertFalse(row("Slow Lake").exists, "the deleted patch is still in the list")
    app.buttons["Undo"].tap()
    wait(row("Slow Lake"), "Undo did not bring it back")
  }

  func testOpensALink() {
    openList()
    app.buttons["share"].tap()
    wait(app.buttons["Open a Link"], "no menu to open a link")
    keep("8-share")
    app.buttons["Open a Link"].tap()
    let field = app.alerts.textFields.firstMatch
    wait(field, "nowhere to paste a link")
    field.typeText("#patch=1.i1ZyyilNVfDILy1S0rE0iAUAz") // ["Blue Hour", 90]
    app.alerts.buttons["Open"].tap()
    wait(app.staticTexts["said"], "it did not say what it opened", "label CONTAINS 'Blue Hour'")
    app.buttons["Done"].tap()
    wait(app.buttons["Patch: Blue Hour"], "the patch in the link is not the one playing")
  }
}
