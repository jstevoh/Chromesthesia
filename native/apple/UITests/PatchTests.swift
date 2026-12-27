import XCTest

/// Saves, finds, stars, deletes and opens patches as a person does.
@MainActor
final class PatchTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launchArguments = ["--first-visit", "-hasPlayed", "YES"]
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
  /// The keyboard lifts the half-high sheet, and when it goes the sheet comes down again. A finger waits
  /// for that; a tap here goes to where the button was when it was looked up, and misses.
  private func tapOnceStill(_ button: XCUIElement) {
    wait(app.keyboards.firstMatch, "the keyboard stayed", "exists == false")
    var before = CGRect.null
    for _ in 0..<20 where before != button.frame {
      before = button.frame
      sleep(1)
    }
    XCTAssertEqual(before, button.frame, "it does not stand still")
    button.tap()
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
    app.buttons["Favorite Slow Lake"].tap()
    keep("7-your-patches")

    // Closed and opened again: it is still there, with its star.
    app.terminate()
    app.launchArguments = ["-hasPlayed", "YES"]
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 60), "the app did not open again")
    openList()
    app.buttons["Favorites"].tap()
    wait(row("Slow Lake"), "the patch or its star was forgotten")
    app.buttons["More for Slow Lake"].tap()
    wait(app.buttons["Delete"], "no menu for the patch")
    app.buttons["Delete"].tap()
    wait(app.buttons["Undo"], "nothing to undo with")
    XCTAssertFalse(row("Slow Lake").exists, "the deleted patch is still in the list")
    app.buttons["Undo"].tap()
    wait(row("Slow Lake"), "Undo did not bring it back")
  }

  /// The first person to try the app found neither the patches nor Save (2.86). Both are on the main screen
  /// now: the next sound is one tap away, and so is keeping this one.
  func testStepsToAnotherSoundAndSavesItFromTheMainScreen() {
    let sound = app.buttons["patches"], first = sound.label
    app.buttons["next-sound"].tap()
    wait(sound, "the next sound did not come", "NOT label == '\(first)'")
    let next = sound.label
    app.buttons["previous-sound"].tap()
    wait(sound, "the sound before it did not come back", "label == '\(first)'")
    app.buttons["next-sound"].tap()
    wait(sound, "the next sound did not come again", "label == '\(next)'")
    app.buttons["save-sound"].tap()
    let field = app.alerts.textFields.firstMatch
    wait(field, "nothing asked for a name")
    field.typeText("Slow Lake")
    app.alerts.buttons["Save"].tap()
    wait(sound, "the saved sound is not the one that plays", "label == 'Patch: Slow Lake'")
    openList()
    app.buttons["Yours"].tap()
    wait(row("Slow Lake"), "the saved sound is not in the list")
    XCTAssertTrue(row("Slow Lake").isSelected, "the saved sound is not the one shown as playing")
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
    tapOnceStill(app.buttons["Done"])
    wait(app.buttons["Done"], "the list did not close", "exists == false")
    wait(app.buttons["Patch: Blue Hour"], "the patch in the link is not the one playing")
  }
}
