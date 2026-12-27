import ImageIO
import XCTest

/// Opens the app as a person does, and keeps a picture of each screen for the pull request.
@MainActor
final class PlayTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launchArguments = ["--first-visit", "-hasPlayed", "YES", "--measure-video"] // nothing is stored, but it doesn't start with Tap to play; and a line of numbers in a video's bar, for testPlaysAVideo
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
    waitForSound()
    let points = app.staticTexts["points-drawn"]
    XCTAssertTrue(points.waitForExistence(timeout: 10))
    let first = points.label
    sleep(4)
    let told = points.label
    keep("2-plays")
    measured("points: \(first) | \(told)")
    // Four times a second in GitHub's simulators, which are told to move less; as often as the screen elsewhere.
    XCTAssertGreaterThan(number("drawn", in: told) - number("drawn", in: first), 10, "the points stand still on the screen: \(first) | \(told)")
    app.buttons["Stop"].tap()
    XCTAssertTrue(app.buttons["Play"].waitForExistence(timeout: 5))
  }

  /// The system's audio service can be slow. The screen must not wait for it, neither while the app
  /// opens nor on Play. It once did, and the app crashed.
  func testAnswersWhileTheSpeakersAreSlow() {
    app.terminate()
    app.launchArguments = ["--first-visit", "-hasPlayed", "YES", "-speakersWait", "90"]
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

  /// iOS can restart its audio service, and then every audio object the app has is dead. The app stops, says
  /// so, and the next Play is heard. Before 2026-12-26 Play failed until the app was closed.
  func testPlaysAfterTheSoundServiceRestarts() throws {
    app.terminate()
    app.launchArguments = ["--first-visit", "-hasPlayed", "YES", "--measure-video", "-soundRestarts", "4"]
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180), "the app did not open")
    app.buttons["play"].tap()
    waitForSound()
    let says = app.staticTexts["The system restarted its sound. Press Play to go on."]
    XCTAssertTrue(says.waitForExistence(timeout: 60), "the app does not tell that the sound stopped")
    XCTAssertTrue(app.buttons["Play"].waitForExistence(timeout: 10), "it says it plays, and nothing is heard")
    keep("26-sound-restarted")
    app.buttons["play"].tap()
    let points = app.staticTexts["points-drawn"]
    XCTAssertTrue(points.waitForExistence(timeout: 10), "Play did not answer")
    waitForSound()
    let first = points.label
    sleep(4)
    XCTAssertTrue(points.exists, "the sound stopped again")
    let told = points.label
    measured("after the restart: \(first) | \(told)")
    XCTAssertGreaterThan(number("sound", in: told) - number("sound", in: first), 1, "nothing is heard after the restart: \(first) | \(told)")
    XCTAssertFalse(says.exists)
  }

  /// A first visit starts with one tap anywhere on the picture, and says what to try next. Then the
  /// legend tells what is heard, and closes and opens again.
  func testTheFirstVisitAndTheLegend() {
    app.terminate()
    app.launchArguments = ["--first-visit", "-hasPlayed", "NO"]
    app.launch()
    let start = app.buttons["tap-to-play"]
    XCTAssertTrue(start.waitForExistence(timeout: 180), "the first visit has no start")
    keep("18-first-visit")
    start.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).tap()
    let close = app.buttons["hints-close"]
    XCTAssertTrue(close.waitForExistence(timeout: 20), "no hints came")
    XCTAssertTrue(app.buttons["Stop"].exists, "the tap did not play")
    XCTAssertFalse(start.exists)
    XCTAssertTrue(app.buttons["hint-sound"].exists, "nothing says that there are other sounds")
    XCTAssertLessThanOrEqual(app.buttons["hint-surprise"].frame.maxY, app.buttons["play"].frame.minY, "the hints lie over the bar")
    keep("19-hints")
    close.tap()
    XCTAssertTrue(close.waitForNonExistence(timeout: 10))
    let says = app.staticTexts["legend-pitch"]
    XCTAssertTrue(says.waitForExistence(timeout: 10), "no legend")
    XCTAssertEqual(says.label, "Color picks the note")
    keep("20-legend")
    app.buttons["legend-close"].tap()
    XCTAssertTrue(app.buttons["legend-open"].waitForExistence(timeout: 10))
    XCTAssertFalse(says.exists)
    app.buttons["legend-open"].tap()
    XCTAssertTrue(says.waitForExistence(timeout: 10))
  }

  /// Apple asks for the privacy policy inside the app, and the licences ask to be shown.
  func testTellsAboutItself() {
    app.buttons["picture"].tap()
    let about = app.buttons["About Chromesthesia"]
    XCTAssertTrue(about.waitForExistence(timeout: 60), "About is not in sight as the menu opens")
    XCTAssertTrue(about.isHittable, "About is out of reach as the menu opens") // no swipe: a person would not look for it
    about.tap()
    XCTAssertTrue(app.staticTexts["version"].waitForExistence(timeout: 20), "About did not open")
    XCTAssertTrue(app.staticTexts["version"].label.hasPrefix("Version 1"))
    for link in ["privacy", "support"] { XCTAssertTrue(app.descendants(matching: .any)[link].firstMatch.exists, "no link to \(link)") }
    keep("21-about")
    app.buttons["notices"].tap()
    let notices = app.staticTexts["notices-text"]
    XCTAssertTrue(notices.waitForExistence(timeout: 10))
    XCTAssertTrue(notices.label.contains("Google Inc."), "the licences are missing")
  }

  func testChoosesAPatchAndAPicture() {
    app.buttons["play"].tap()
    app.buttons["patches"].tap()
    let patch = app.staticTexts["Crystal Lattice"] // in the group after First Light's: far enough to scroll, and each swipe takes seconds in a simulator
    // The list first: asked while it still opens, the row is out of reach, and a needless swipe follows.
    XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 20), "the list did not open")
    let inReach = expectation(for: NSPredicate(format: "hittable == true"), evaluatedWith: app.buttons["Done"])
    wait(for: [inReach], timeout: 20)
    // It opens at the sound playing now. At times it stayed at the top, some 40 rows above (2026-12-27).
    XCTAssertTrue(opensAtTheSound(), "the list did not open at the sound playing now")
    // Three rows at a time, held at the end so that the list stops there. A swipe over the whole iPad once took
    // it from the first patches past the eighth, and every swipe after that went further away.
    for _ in 0..<12 where !patch.isHittable {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)), withVelocity: .slow, thenHoldForDuration: 0.2)
    }
    XCTAssertTrue(patch.isHittable, "the patch is not in the list")
    keep("3-patches")
    patch.tap()
    let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Crystal Lattice'")).firstMatch
    let chosen = expectation(for: NSPredicate(format: "selected == true"), evaluatedWith: row)
    wait(for: [chosen], timeout: 10)
    app.buttons["Done"].tap()
    XCTAssertTrue(app.buttons["Patch: Crystal Lattice"].waitForExistence(timeout: 5))
    app.buttons["picture"].tap()
    let city = app.buttons["Night City"] // far up in a phone's menu, which grows from the bar and makes a row only when it is near
    XCTAssertTrue(app.buttons["Colors and Filters"].waitForExistence(timeout: 60), "the menu did not open")
    for _ in 0..<4 where !city.exists { app.swipeDown() }
    city.tap()
    sleep(2)
    keep("4-another-picture")
  }

  /// The trial: how often the list opens at the sound playing now, asked once and as it is now.
  func testCountsOpenings() {
    var opened = [true: 0, false: 0], tries = 0
    let until = Date().addingTimeInterval(1500)
    while Date() < until {
      tries += 1
      for once in [true, false] {
        app.terminate()
        app.launchArguments = ["--first-visit", "-hasPlayed", "YES", "-asksOnce", once ? "YES" : "NO"]
        app.launch()
        XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180))
        app.buttons["play"].tap()
        app.buttons["patches"].tap()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 60))
        let is_ = opensAtTheSound()
        if is_ { opened[once]! += 1 } else { keep("list-\(once)-\(tries)") }
        print("LIST \(tries) asked once \(once): opened at the sound \(is_)")
      }
    }
    measured("LIST of \(tries) openings each: asked once \(opened[true]!) at the sound, asked until there \(opened[false]!)")
  }

  private func opensAtTheSound() -> Bool {
    let row = app.collectionViews.buttons.matching(NSPredicate(format: "label BEGINSWITH 'First Light' AND selected == true")).firstMatch
    return XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND hittable == true"), object: row)], timeout: 15) == .completed
  }

  func testPlaysAVideo() throws {
    app.buttons["picture"].tap()
    app.buttons["Koi Pond"].tap()
    let place = app.sliders["movie-place"]
    // The system's media service opens the file. On a busy Mac at GitHub it took over 30 s, as the speakers do
    // there (waitForSound). Until then the app has to say what it is doing.
    if !place.waitForExistence(timeout: 20) {
      XCTAssertEqual(app.buttons["picture"].label, "Picture, opening", "the video did not open, and the app doesn't say so")
      XCTAssertTrue(place.waitForExistence(timeout: 40), "the video did not open")
    }
    XCTAssertLessThanOrEqual(place.frame.maxY, app.buttons["play"].frame.minY, "the video's bar lies over the bar with Play")
    XCTAssertFalse(app.buttons["movie-sound"].exists || app.buttons["movie-effects"].exists, "switches for a sound that this video doesn't have")
    let start = place.value as? String ?? ""
    XCTAssertTrue(start.hasPrefix("0:00"), "it moves before Play: \(start)")
    let pace = app.staticTexts["movie-pace"]
    // Told by its frames, which only add up. Its place is at 0:00 again after 12 s, and a busy Mac that looked only
    // once in 15 s saw just that.
    let moving = NSPredicate(format: "label MATCHES %@", ".* new [0-9]{2,} .*")
    XCTAssertFalse(moving.evaluate(with: pace), "its frames move before Play: \(pace.label)")
    app.buttons["play"].tap()
    let moves = expectation(for: moving, evaluatedWith: pace)
    wait(for: [moves], timeout: 15)
    waitForSound()
    pace.tap() // counts from here: the first moment after Play is not what is measured
    sleep(1)
    let first = pace.label
    sleep(4)
    let told = pace.label
    measured("video pace: \(first) | \(told)")
    keep("7-video")
    XCTAssertLessThan(number("behind", in: told), 0.25, "the points play an old frame: \(told)")
    let drawn = number("drawn", in: told) - number("drawn", in: first)
    XCTAssertGreaterThan(drawn, 10, "the points stand still on the screen: \(first) | \(told)")
    // First Light's points are at h/2 + sin(t * 0.9 + i * 0.55) * 0.3 h, and t gains 0.36 a second:
    // where the first two are tells how long the engine has played.
    func played(_ words: String) -> Double {
      let y = words.split(separator: " ").suffix(2).compactMap { Double($0) }.map { ($0 - 0.5) / 0.3 }
      return atan2(y[0], (y[1] - y[0] * cos(0.55)) / sin(0.55)) / (0.9 * 0.36)
    }
    let turn = 2 * Double.pi / (0.9 * 0.36), length = 12.0
    let sound = (played(told) - played(first) + turn).truncatingRemainder(dividingBy: turn)
    let video = number("video", in: told) - number("video", in: first)
    // A Mac that is short of time drops sound (GitHub's once dropped 0.5 s of 15), and the video goes on. The app counts
    // what was dropped, so that the two clocks are still held to each other as closely.
    let missed = number("missed", in: told) - number("missed", in: first)
    // The video starts again every 12 s, and one that is slow to answer reads the second line later than that.
    let apart = (sound + missed - video).remainder(dividingBy: length)
    measured("video clock: sound \(sound) missed \(missed) video \(video) apart \(apart)")
    XCTAssertEqual(apart, 0, accuracy: 0.4, "the sound played \(sound) s and missed \(missed) s while the video played \(video) s")
    XCTAssertLessThan(missed, sound, "more sound is dropped than played")
    app.buttons["Stop"].tap()
    XCTAssertTrue(app.buttons["Play"].waitForExistence(timeout: 5))
    sleep(1)
    let stopped = place.value as? String
    let shown = (stopped ?? "").prefix { $0 != " " }.split(separator: ":").compactMap { Double($0) }
    XCTAssertEqual(shown.count, 2, "the slider says no time: \(stopped ?? "nothing")")
    XCTAssertEqual(shown.reduce(0) { $0 * 60 + $1 }, number("video", in: pace.label), accuracy: 1.1, "the slider is not where the video is")
    sleep(3)
    XCTAssertEqual(place.value as? String, stopped, "it goes on after Stop")
    // A simulator has no camera, so what is tried is that the app says so and keeps its picture.
    app.buttons["picture"].tap()
    app.buttons["Use the Camera"].tap()
    XCTAssertTrue(app.staticTexts["There is no camera on this device."].waitForExistence(timeout: 10))
    XCTAssertTrue(place.exists, "the video is gone")
    keep("8-no-camera")
    // A filter colours a video too, which the system draws and not the app. The pond is a dark blue-green. Psychedelic makes
    // it blue: 71 to 100 % of this part in every second of the video, against 0 to 6 % without.
    let without = try blue()
    XCTAssertLessThan(without, 0.15, "the pond is blue before the filter, so this measures nothing")
    app.buttons["picture"].tap()
    let look = app.buttons["Colors and Filters"]
    XCTAssertTrue(look.waitForExistence(timeout: 60), "the menu did not open")
    look.tap()
    let filter = app.buttons["filter-trippy"], list = app.collectionViews.firstMatch
    XCTAssertTrue(app.buttons["palette-Sunset"].waitForExistence(timeout: 60), "the look did not open")
    XCTAssertTrue(reach(filter, in: list) { list.swipeUp(velocity: .slow) }, "the filters are out of reach")
    filter.tap()
    wait(for: [expectation(for: NSPredicate(format: "selected == true"), evaluatedWith: filter)], timeout: 60)
    if app.frame.width < 500 { // on a phone the look covers the video
      app.staticTexts["Colors and filters"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
    }
    sleep(3)
    keep("22-filtered-video")
    let with = try blue()
    measured("video filter: \(without) of the pond is blue without, \(with) with")
    XCTAssertGreaterThan(with, 0.5, "the filter does not reach the video")
  }

  /// How much of the picture is blue, clearly more than it is green, a little above its middle, where no control lies.
  private func blue() throws -> Double {
    let shot = XCUIScreen.main.screenshot().pngRepresentation, stage = app.descendants(matching: .any)["stage"].firstMatch.frame
    let source = try XCTUnwrap(CGImageSourceCreateWithData(shot as CFData, nil)), screen = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil))
    let scale = CGFloat(screen.width) / app.frame.width
    let band = CGRect(x: stage.minX + stage.width * 0.05, y: stage.minY + stage.height * 0.25, width: stage.width * 0.9, height: stage.height * 0.2)
    let part = band.applying(CGAffineTransform(scaleX: scale, y: scale))
    let cut = try XCTUnwrap(screen.cropping(to: part)), width = 90, height = 40
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    let space = try XCTUnwrap(CGColorSpace(name: CGColorSpace.sRGB))
    try pixels.withUnsafeMutableBytes { place in
      let context = try XCTUnwrap(CGContext(data: place.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
      context.draw(cut, in: CGRect(x: 0, y: 0, width: width, height: height))
    }
    let count = stride(from: 0, to: pixels.count, by: 4).filter { Double(pixels[$0 + 2]) > 1.5 * Double(pixels[$0 + 1]) + 3 }.count
    return Double(count) / Double(width * height)
  }

  /// Numbers for the log, where use-app.sh prints them.
  private func measured(_ words: String) {
    let note = XCTAttachment(string: words)
    note.name = "measured"
    note.lifetime = .keepAlways
    add(note)
  }
  private func waitForSound() {
    let sounds = expectation(for: NSPredicate(format: "label == 'Stop' AND NOT (value == 'Waiting for the speakers')"), evaluatedWith: app.buttons["play"])
    wait(for: [sounds], timeout: 60)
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

  /// Another path from the list, then one of the person's own: made, saved, found and deleted.
  func testMovesThePointsAlongAnotherPath() {
    app.buttons["play"].tap()
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    XCTAssertTrue(app.sliders["volume"].waitForExistence(timeout: 60), "the controls did not open")
    app.buttons["Scan"].tap()
    let make = app.buttons["make-path"], rose = app.buttons["path-Rose Petals"], mine = app.buttons["path-My Loop"]
    XCTAssertTrue(make.waitForExistence(timeout: 60), "the paths did not open")
    keep("27-paths")
    reach(rose)
    rose.tap()
    wait(for: [expectation(for: NSPredicate(format: "selected == true"), evaluatedWith: rose)], timeout: 60)
    keep("28-another-path")

    reach(make)
    make.tap()
    XCTAssertTrue(app.descendants(matching: .any)["path-shape"].firstMatch.waitForExistence(timeout: 60), "the maker has no controls")
    let wobble = app.sliders["path-Wobble"]
    reach(wobble)
    let before = wobble.value as? String
    drag(wobble, from: 0)
    XCTAssertNotEqual(wobble.value as? String, before)
    keep("29-make-a-path")
    reach(app.buttons["save-path"])
    app.buttons["save-path"].tap()
    let field = app.alerts.textFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 20), "nothing asked for a name")
    field.typeText("My Loop")
    app.alerts.buttons["Save"].tap()
    XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 60), "the keyboard stayed")
    reach(mine)
    XCTAssertTrue(mine.isSelected, "the saved path is not the one that plays")
    keep("30-my-path")
    reach(app.buttons["delete-path"])
    app.buttons["delete-path"].tap()
    XCTAssertTrue(app.buttons["delete-path"].waitForNonExistence(timeout: 60), "the path was not deleted")
    XCTAssertFalse(mine.exists, "the deleted path is still there")

    let write = app.buttons["write-path"], across = app.descendants(matching: .any)["formula-x"].firstMatch
    reach(write)
    write.tap()
    XCTAssertTrue(across.waitForExistence(timeout: 60), "the equations did not open")
    reach(across)
    across.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.85)).tap()
    across.typeText("+cos(t)")
    let typed = expectation(for: NSPredicate(format: "value CONTAINS '+cos(t)'"), evaluatedWith: across)
    XCTAssertEqual(XCTWaiter.wait(for: [typed], timeout: 20), .completed, "what was typed did not stay: \(across.value ?? "")")
    keep("31-write-a-path")
    // The maker's sliders are open above it. They used to close at the first letter, and the list jumped.
    let screen = app.frame, keys = app.keyboards.firstMatch.frame
    XCTAssertTrue(across.frame.maxY > screen.minY + 100 && across.frame.maxY <= (keys.isEmpty ? screen.maxY : keys.minY), "the end of the equation being typed is out of sight: \(across.frame), the keyboard \(keys)")
    XCTAssertFalse(app.staticTexts["formula-trouble"].exists, "cos(t) is not understood")
  }
  /// Scrolls the controls to it, down and then up again. The rows are made as they come near.
  private func reach(_ element: XCUIElement) {
    let list = app.collectionViews.firstMatch
    for _ in 0..<8 where !element.isHittable { list.swipeUp(velocity: .slow) }
    for _ in 0..<12 where !element.isHittable { list.swipeDown(velocity: .slow) }
    XCTAssertTrue(element.isHittable, "\(element) is out of reach")
  }

  func testPlaysALandscape() {
    app.buttons["play"].tap()
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    XCTAssertTrue(app.sliders["volume"].waitForExistence(timeout: 60), "the controls did not open")
    let mode = app.descendants(matching: .any)["soundMode"].firstMatch, reach = app.sliders["landscapeReach"]
    XCTAssertTrue(mode.waitForExistence(timeout: 60), "no menu of the sound modes")
    XCTAssertFalse(reach.exists, "Reach is there before its mode is chosen")
    mode.tap()
    let landscape = app.buttons["Landscape"]
    XCTAssertTrue(landscape.waitForExistence(timeout: 60), "the menu did not open")
    landscape.tap()
    XCTAssertTrue(reach.waitForExistence(timeout: 60), "Landscape has no controls")
    XCTAssertEqual(reach.value as? String, "35 %")
    drag(reach, from: 0.35)
    keep("23-landscape")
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

  func testHearsEdgesAndTexture() {
    app.buttons["play"].tap()
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    XCTAssertTrue(app.sliders["volume"].waitForExistence(timeout: 60), "the controls did not open")
    let list = app.collectionViews.firstMatch, isOn = app.switches["Hear edges and texture"].firstMatch, filter = app.descendants(matching: .any)["voiceMappings.cutoff"].firstMatch
    XCTAssertTrue(reach(isOn, in: list) { list.swipeUp(velocity: .slow) }, "the switch is out of reach")
    XCTAssertEqual(isOn.value as? String, "0")
    turn(isOn, to: "1")
    XCTAssertTrue(reach(filter, in: list) { list.swipeUp(velocity: .slow) }, "the filter's menu is out of reach")
    XCTAssertTrue("\(filter.label) \(filter.value ?? "")".contains("Edges"), "the filter follows something else: \(filter.label) \(filter.value ?? "")")
    keep("17-edges-and-texture")
    let onMotion = app.switches["Play on motion"].firstMatch, needed = app.sliders["motionAmount"]
    XCTAssertTrue(reach(onMotion, in: list) { list.swipeUp(velocity: .slow) }, "the switch for motion is out of reach")
    turn(onMotion, to: "1")
    XCTAssertTrue(reach(needed, in: list) { list.swipeUp(velocity: .slow) }, "no slider for how much must move")
    XCTAssertEqual(needed.value as? String, "5 %")
    keep("24-motion")
  }

  func testPlaysThePicturesColors() {
    app.buttons["play"].tap()
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    let mode = app.descendants(matching: .any)["soundMode"].firstMatch
    XCTAssertTrue(mode.waitForExistence(timeout: 60), "no menu of the sound modes")
    XCTAssertFalse(app.buttons["colourOn.0"].exists, "the colors are there in Points")
    mode.tap()
    let color = app.buttons["Color"]
    XCTAssertTrue(color.waitForExistence(timeout: 60), "the menu did not open")
    color.tap()
    // High to low, so the lowest of the four is the last row.
    let highest = app.buttons["colourOn.3"], lowest = app.buttons["colourOn.0"], list = app.collectionViews.firstMatch
    XCTAssertTrue(highest.waitForExistence(timeout: 60), "the picture's colors are not there")
    keep("22-colors")
    XCTAssertTrue(reach(lowest, in: list) { list.swipeUp(velocity: .slow) }, "the lowest color is out of reach")
    XCTAssertEqual(lowest.value as? String, "On")
    lowest.tap()
    wait(for: [expectation(for: NSPredicate(format: "value == 'Off'"), evaluatedWith: lowest)], timeout: 60)
    keep("23-one-color-silent")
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

    XCTAssertTrue(reach(isOn, in: list) { list.swipeDown(velocity: .slow) }, "the drone's switch is out of reach")
    turn(isOn, to: "0")
  }

  func testReadsThePictureAsAScore() {
    app.buttons["play"].tap()
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    let mode = app.descendants(matching: .any)["soundMode"].firstMatch
    XCTAssertTrue(mode.waitForExistence(timeout: 60), "no menu of the sound modes")
    mode.tap()
    let score = app.buttons["Score"]
    XCTAssertTrue(score.waitForExistence(timeout: 60), "the menu did not open")
    score.tap()
    let sweep = app.sliders["scoreTime"], list = app.collectionViews.firstMatch
    XCTAssertTrue(reach(sweep, in: list) { list.swipeUp(velocity: .slow) }, "the sweep is out of reach")
    XCTAssertEqual(sweep.value as? String, "8.0 s")
    XCTAssertFalse(app.sliders["cutoffMod"].exists, "the points' controls are still there")
    waitForSound()
    sleep(2)
    keep("24-score")
    drag(sweep, from: 0.58) // 8 s, by octaves from 0.5 to 60
    keep("25-score-sweep")
  }

  /// The colours, a filter and a picture that the app makes itself.
  func testChangesTheLook() {
    app.buttons["picture"].tap()
    let make = app.buttons["Make a New Picture"]
    XCTAssertTrue(make.waitForExistence(timeout: 60), "the menu did not open")
    make.tap()
    let made = expectation(for: NSPredicate(format: "label == 'Picture: New Picture'"), evaluatedWith: app.descendants(matching: .any)["stage"].firstMatch)
    wait(for: [made], timeout: 60) // unoptimized, on a busy Mac
    app.buttons["play"].tap()
    app.buttons["picture"].tap()
    let look = app.buttons["Colors and Filters"]
    XCTAssertTrue(look.waitForExistence(timeout: 60), "the menu did not open again")
    look.tap()
    let sunset = app.buttons["palette-Sunset"], filter = app.buttons["filter-trippy"]
    XCTAssertTrue(sunset.waitForExistence(timeout: 60), "the look did not open")
    XCTAssertFalse(sunset.isSelected)
    let list = app.collectionViews.firstMatch
    XCTAssertTrue(reach(sunset, in: list) { list.swipeUp(velocity: .slow) }, "the palettes are out of reach")
    sunset.tap()
    wait(for: [expectation(for: NSPredicate(format: "selected == true"), evaluatedWith: sunset)], timeout: 60)
    keep("16-palettes")
    // The filters still answer after the view is drawn again. On an iPad, where they are in sight all along, three of the six
    // had stopped: their samples had become elements of their own (LookControls.swift).
    XCTAssertTrue(reach(filter, in: list) { list.swipeUp(velocity: .slow) }, "the filters are out of reach")
    filter.tap()
    wait(for: [expectation(for: NSPredicate(format: "selected == true"), evaluatedWith: filter)], timeout: 60)
    keep("17-filters")
  }

  func testPlaysASequence() {
    app.buttons["play"].tap()
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    XCTAssertTrue(app.sliders["volume"].waitForExistence(timeout: 60), "the controls did not open")
    app.buttons["Steps"].tap()
    let preset = app.descendants(matching: .any)["sequencer-preset"].firstMatch, isOn = app.switches["isDroneSequencerEnabled"].firstMatch
    XCTAssertTrue(preset.waitForExistence(timeout: 60), "no menu of the sequences")
    XCTAssertEqual(isOn.value as? String, "0")
    preset.tap()
    let pulse = app.buttons["Minimal Pulse"]
    XCTAssertTrue(pulse.waitForExistence(timeout: 60), "the menu did not open")
    pulse.tap()
    wait(for: [expectation(for: NSPredicate(format: "value == '1'"), evaluatedWith: isOn)], timeout: 60)

    // The kick is on the first step, and the bass is not until it is tapped.
    let list = app.collectionViews.firstMatch, kick = app.buttons["step.0.0"], bass = app.buttons["step.1.0"]
    XCTAssertTrue(reach(bass, in: list) { list.swipeUp(velocity: .slow) }, "the steps are out of reach")
    XCTAssertEqual(kick.value as? String, "On")
    XCTAssertEqual(bass.label, "Bass, step 1")
    XCTAssertEqual(bass.value as? String, "Off")
    bass.tap()
    wait(for: [expectation(for: NSPredicate(format: "value == 'On' AND selected == true"), evaluatedWith: bass)], timeout: 60)
    keep("16-steps")

    // Its own sliders are under the grid.
    let note = app.sliders["droneSequencerVoices.pitch.16"]
    XCTAssertTrue(reach(note, in: list) { list.swipeUp(velocity: .slow) }, "the step's note is out of reach")
    XCTAssertEqual(note.value as? String, "C2")
    drag(note, from: 1.0 / 6)
    keep("17-one-step")

    XCTAssertTrue(reach(bass, in: list) { list.swipeDown(velocity: .slow) }, "the steps are out of reach")
    bass.tap() // on and chosen, so it goes off
    wait(for: [expectation(for: NSPredicate(format: "value == 'Off'"), evaluatedWith: bass)], timeout: 60)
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
    app.launchArguments = ["-hasPlayed", "YES"]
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

  /// Turns a switch by its own end of the row, with a touch as long as a finger's. On a Mac without time to spare the
  /// simulator loses a touch now and then, or hands the app its beginning and end at once, and the system's switch takes
  /// one of a few ms for none (2026-12-27: of 244 touches 2 never came and 5 did nothing, 4 of these under 30 ms). Such a
  /// one is no trial of the app, and is made again. A whole touch that turns nothing fails.
  private func turn(_ one: XCUIElement, to value: String) {
    let end = one.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5))
    let file = "/tmp/chromesthesia-touch-\(ProcessInfo.processInfo.environment["SIMULATOR_UDID"] ?? "")"
    func touch() -> (ended: Int, long: Int) {
      let two = ((try? String(contentsOfFile: file, encoding: .utf8)) ?? "").split(separator: " ").compactMap { Int($0) }
      return two.count == 2 ? (two[0], two[1]) : (0, 0)
    }
    for _ in 1...3 {
      let before = touch()
      end.press(forDuration: 0.1)
      var now = touch()
      for _ in 0..<20 where now.ended == before.ended { usleep(500_000); now = touch() }
      let isWhole = now.ended != before.ended && now.long >= 60
      let turned = expectation(for: NSPredicate(format: "value == %@", value), evaluatedWith: one)
      if XCTWaiter.wait(for: [turned], timeout: isWhole ? 60 : 10) == .completed { return }
      measured("a touch on \(one) did nothing: \(now.ended == before.ended ? "it never came" : "the app saw it for \(now.long) ms")")
      if isWhole { return XCTFail("\(one) did not turn") }
    }
    XCTFail("no whole touch came to \(one)")
  }

  /// Swipes until all of an element is in sight and the list stands still. A row half under the
  /// list's edge is hittable to XCUITest too, and on a slow Mac so is one that still glides: a tap
  /// then goes to what has come in its place, or only stops the list. When a swipe moved
  /// nothing, `freed` finds out what does.
  private func reach(_ element: XCUIElement, in list: XCUIElement, _ swipe: () -> Void) -> Bool {
    var before: CGRect?
    for _ in 0..<12 {
      if element.isHittable {
        var place = element.frame
        for _ in 0..<20 {
          usleep(300_000)
          let now = element.frame
          if now == place { break }
          place = now
        }
        if element.isHittable && list.frame.minY <= place.minY && place.maxY <= list.frame.maxY { return true }
        if place == before {
          guard freed(element, in: list) else { return false }
          before = nil
          continue
        }
        before = place
      }
      swipe()
    }
    return false
  }

  /// A list that a slow swipe from its middle did not move. A person's own drag from there has to: if only the margin
  /// moves it, a person is stuck too, and that is the app's fault. The job's log says what was under the finger.
  private func freed(_ element: XCUIElement, in list: XCUIElement) -> Bool {
    keep("25-a-swipe-moved-nothing")
    let middle = CGPoint(x: list.frame.midX, y: list.frame.midY), share = element.frame.maxY > list.frame.maxY ? 0.3 : -0.3
    let under = [app.buttons, app.switches, app.sliders].flatMap(\.allElementsBoundByIndex).filter { $0.exists && $0.frame.contains(middle) }.map { "\($0.identifier) \($0.label)" }
    func moves(inTheMargin: Bool) -> Bool {
      let place = element.frame
      list.scroll(by: share, inTheMargin: inTheMargin)
      sleep(2)
      return !element.exists || element.frame != place
    }
    let byADrag = moves(inTheMargin: false), byTheMargin = byADrag || moves(inTheMargin: true)
    let told = XCTAttachment(string: "a slow swipe from \(middle) moved nothing; under it: \(under); a drag from there \(byADrag ? "moves it" : "moves nothing"); \(byADrag ? "the margin was not tried" : byTheMargin ? "the margin moves it" : "nor does the margin")")
    told.name = "measured"
    told.lifetime = .keepAlways
    add(told)
    XCTAssertTrue(byADrag, "a person can't scroll the list from there")
    return byADrag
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
