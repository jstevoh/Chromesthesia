import XCTest

/// Records while it plays, and exports without waiting, as a person does.
@MainActor
final class RecordTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launchArguments = ["--first-visit", "-hasPlayed", "YES", "--no-recordings-yet"]
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180), "the app did not open")
  }
  override func tearDown() async throws {
    if (testRun?.totalFailureCount ?? 0) > 0 { keep("9-failed-\(name.filter(\.isLetter))") }
  }
  private func keep(_ name: String) {
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }
  private func wait(_ element: XCUIElement, _ what: String, _ rule: String = "hittable == true", _ seconds: Double = 20) {
    let done = XCTNSPredicateExpectation(predicate: NSPredicate(format: rule), object: element)
    XCTAssertEqual(XCTWaiter().wait(for: [done], timeout: seconds), .completed, "\(what). On the screen: \(app.staticTexts.allElementsBoundByIndex.map(\.label))")
  }

  func testRecordsAndExports() {
    app.buttons["record"].tap()
    wait(app.buttons["start"], "the screen did not open")
    XCTAssertFalse(app.buttons["take"].exists)
    app.collectionViews.buttons["Sound"].tap() // the sheet's: on an iPad the page of controls beside it has one too
    app.buttons["start"].tap() // plays too
    wait(app.buttons["finish"], "it does not record")
    wait(app.buttons["finish"], "no sound reaches the recording", "NOT label CONTAINS 'Waiting'", 60)
    sleep(4)
    keep("8-records")
    app.buttons["finish"].tap()
    let takes = app.buttons.matching(identifier: "take")
    wait(takes.firstMatch, "no recording in the list", "exists == true")
    let first = takes.firstMatch.label
    XCTAssertTrue(first.contains("First Light") && !first.contains("0:00"), first)

    app.buttons["Video"].tap()
    app.buttons["length"].tap()
    app.buttons["10 seconds"].tap()
    XCTAssertTrue(app.staticTexts["about"].label.contains("1080 × 1920"), app.staticTexts["about"].label)
    keep("9-video-maker")
    app.buttons["export"].tap()
    // Ten seconds of 1080 by 1920; a Mac without a graphics chip encodes them slower than they play.
    wait(takes.element(boundBy: 1), "the export is not in the list", "exists == true", 180)
    XCTAssertTrue((0..<2).contains { takes.element(boundBy: $0).label.contains("0:10") }, "the export is not ten seconds long")
    keep("9-recordings")
  }

  /// A video is offered both ways too, and made without playing it.
  func testExportsAVideo() {
    app.buttons["picture"].tap()
    app.buttons["Koi Pond"].tap()
    wait(app.sliders["movie-place"], "the video did not open", "exists == true", 60)
    app.buttons["record"].tap()
    wait(app.buttons["start"], "the screen did not open")
    app.collectionViews.buttons["Video"].tap()
    wait(app.staticTexts["about"], "a video is not offered as a film", "exists == true")
    app.collectionViews.buttons["Sound"].tap() // made in a second or two; the kit's tests make the film
    app.buttons["length"].tap()
    app.buttons["10 seconds"].tap()
    app.buttons["export"].tap()
    let take = app.buttons.matching(identifier: "take").firstMatch
    wait(take, "the export is not in the list", "exists == true", 60)
    XCTAssertTrue(take.label.contains("0:10"), take.label)
    keep("9-exported-a-video")
  }
}
