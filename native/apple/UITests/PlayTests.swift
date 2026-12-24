import XCTest

/// Opens the app as a person does, and keeps a picture of each screen for the pull request.
@MainActor
final class PlayTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launchArguments = ["--first-visit"]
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
    app.launchArguments = ["--first-visit", "-speakersWait", "90"]
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180), "the app did not open")
    let began = Date()
    app.buttons["play"].tap()
    XCTAssertTrue(app.buttons["Stop"].waitForExistence(timeout: 60), "Play did not answer")
    XCTAssertEqual(app.buttons["play"].value as? String, "Waiting for the speakers", "the speakers were not slow, so this measures nothing")
    app.buttons["patches"].tap()
    XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 60), "the list did not open")
    let took = Date().timeIntervalSince(began)
    XCTAssertLessThan(took, 90, "the screen waited for the speakers")
  }

  func testChoosesAPatchAndAPicture() {
    app.buttons["play"].tap()
    app.buttons["patches"].tap()
    let patch = app.staticTexts["Crystal Lattice"] // the eighth: far enough to scroll, and each swipe takes seconds in a simulator
    // The list first: asked while it still opens, the row is out of reach, and a needless swipe follows.
    XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 20), "the list did not open")
    let inReach = expectation(for: NSPredicate(format: "hittable == true"), evaluatedWith: app.buttons["Done"])
    wait(for: [inReach], timeout: 20)
    for _ in 0..<8 where !patch.isHittable { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(patch.isHittable, "the patch is not in the list")
    keep("3-patches")
    patch.tap()
    let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Crystal Lattice'")).firstMatch
    let chosen = expectation(for: NSPredicate(format: "selected == true"), evaluatedWith: row)
    wait(for: [chosen], timeout: 10)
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

  func testChangesAnEffectAndTheReverb() {
    app.buttons["play"].tap()
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    XCTAssertTrue(app.sliders["volume"].waitForExistence(timeout: 60), "the controls did not open")
    app.buttons["Effects"].tap()
    let slot = app.descendants(matching: .any)["characterEffect"].firstMatch
    XCTAssertTrue(slot.waitForExistence(timeout: 60), "no menu for the first effect")
    keep("10-effects")
    slot.tap()
    let fuzz = app.buttons["Fuzz"]
    XCTAssertTrue(fuzz.waitForExistence(timeout: 60), "the menu did not open")
    fuzz.tap()
    // First Light has Sweeten there, with 40, 50 and 50 %. Another effect starts where it usually does.
    for (nth, usual) in ["50 %", "60 %", "80 %"].enumerated() {
      let there = expectation(for: NSPredicate(format: "value == %@", usual), evaluatedWith: app.sliders["characterParams.\(nth)"])
      wait(for: [there], timeout: 60)
    }
    drag(app.sliders["characterParams.0"], from: 0.5)
    keep("11-another-effect")

    let reverb = app.sliders["masterReverbSend"]
    // On the list itself: a swipe from the middle of a phone's screen would start on the picture.
    let list = app.collectionViews.firstMatch
    for _ in 0..<12 where !reverb.isHittable { list.swipeUp(velocity: .slow) }
    list.swipeUp(velocity: .slow) // to the end, clear of the screen's edge
    XCTAssertTrue(reverb.isHittable, "the reverb is out of reach")
    XCTAssertEqual(reverb.value as? String, "0 %")
    drag(reverb, from: 0)
    keep("12-output")
  }

  func testPlaysADrone() {
    app.buttons["play"].tap()
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    XCTAssertTrue(app.sliders["volume"].waitForExistence(timeout: 60), "the controls did not open")
    app.buttons["Drone"].tap()
    let preset = app.descendants(matching: .any)["drone-preset"].firstMatch, isOn = app.switches["isDroneEnabled"].firstMatch
    XCTAssertTrue(preset.waitForExistence(timeout: 60), "no menu of the drones")
    XCTAssertEqual(isOn.value as? String, "0")
    preset.tap()
    let hum = app.buttons["Industrial Hum"]
    XCTAssertTrue(hum.waitForExistence(timeout: 60), "the menu did not open")
    hum.tap()
    // Choosing one switches the drone on, with that drone's sound.
    wait(for: [expectation(for: NSPredicate(format: "value == '1'"), evaluatedWith: isOn)], timeout: 60)
    drag(app.sliders["droneMasterVolume"], from: 0.5)
    keep("13-drone")

    // A row further down is not there until the list has come to it.
    let list = app.collectionViews.firstMatch, cutoff = app.sliders["droneFilterCutoff"], pitch = app.sliders["droneVoices.freq.0"]
    for _ in 0..<12 where !cutoff.isHittable { list.swipeUp(velocity: .slow) }
    XCTAssertTrue(cutoff.isHittable, "the cutoff is out of reach")
    XCTAssertEqual(cutoff.value as? String, "1200 Hz")
    for _ in 0..<12 where !pitch.isHittable { list.swipeUp(velocity: .slow) }
    XCTAssertTrue(pitch.isHittable, "the first voice is out of reach")
    XCTAssertEqual(pitch.value as? String, "60.0 Hz, B1")
    keep("14-drone-voices")

    for _ in 0..<12 where !isOn.isHittable { list.swipeDown(velocity: .slow) }
    XCTAssertTrue(isOn.isHittable, "the drone's switch is out of reach")
    isOn.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap() // the switch's own end of the row
    wait(for: [expectation(for: NSPredicate(format: "value == '0'"), evaluatedWith: isOn)], timeout: 60)
  }

  /// The patch, a drone and the volume are as they were left, after the app was closed at once.
  func testOpensAsItWasLeft() {
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    let volume = app.sliders["volume"]
    XCTAssertTrue(volume.waitForExistence(timeout: 60), "the controls did not open")
    let usual = volume.value as? String
    drag(volume, from: 0.5)
    app.buttons["Drone"].tap()
    let preset = app.descendants(matching: .any)["drone-preset"].firstMatch, isOn = app.switches["isDroneEnabled"].firstMatch
    XCTAssertTrue(preset.waitForExistence(timeout: 60), "no menu of the drones")
    preset.tap()
    let hum = app.buttons["Industrial Hum"]
    XCTAssertTrue(hum.waitForExistence(timeout: 60), "the menu did not open")
    hum.tap()
    wait(for: [expectation(for: NSPredicate(format: "value == '1'"), evaluatedWith: isOn)], timeout: 60)
    app.buttons["Sound"].firstMatch.tap()
    XCTAssertTrue(volume.waitForExistence(timeout: 60), "the first page did not come back")
    let left = volume.value as? String
    XCTAssertNotEqual(left, usual, "the volume did not move, so this measures nothing")
    sleep(3) // it is kept once a second, and this ends the app without a word

    app.terminate()
    app.launchArguments = []
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180), "the app did not open again")
    XCTAssertEqual(app.buttons["play"].label, "Play", "it opened playing")
    if !volume.exists { app.buttons["sound"].tap() }
    XCTAssertTrue(volume.waitForExistence(timeout: 60), "the controls did not open again")
    XCTAssertEqual(volume.value as? String, left, "the volume was forgotten")
    app.buttons["Drone"].tap()
    XCTAssertTrue(isOn.waitForExistence(timeout: 60), "no drone page")
    XCTAssertEqual(isOn.value as? String, "1", "the drone was forgotten")
    keep("15-as-it-was-left")
  }

  /// Moves a slider's thumb from where it stands to near the end, as slowly as a finger.
  private func drag(_ slider: XCUIElement, from place: CGFloat) {
    let before = slider.value as? String ?? ""
    let thumb = slider.coordinate(withNormalizedOffset: CGVector(dx: min(0.96, max(0.04, place)), dy: 0.5))
    let end = slider.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.5))
    thumb.press(forDuration: 0.3, thenDragTo: end, withVelocity: 80, thenHoldForDuration: 0.5)
    let moved = expectation(for: NSPredicate(format: "value != %@", before), evaluatedWith: slider)
    wait(for: [moved], timeout: 30)
  }
}
