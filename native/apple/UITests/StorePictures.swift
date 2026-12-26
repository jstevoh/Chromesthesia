import XCTest

/// Takes the App Store's pictures of an iPhone or an iPad, only when store-pictures.sh asks (roadmap 2.06).
/// The app sets each scene up itself (App/StoreScene.swift); here is what only a test can do: turn an iPad.
@MainActor
final class StorePictures: XCTestCase {
  func testTakesTheStorePictures() throws {
    try XCTSkipUnless(ProcessInfo.processInfo.environment["STORE_PICTURES"] == "1", "only for the App Store's pictures")
    let app = XCUIApplication(), isPad = UIDevice.current.userInterfaceIdiom == .pad
    if isPad { XCUIDevice.shared.orientation = .landscapeLeft }
    for scene in [1, 3, 4, 5, 6, 7, 8] {
      app.terminate()
      app.launchArguments = ["--first-visit", "--no-recordings-yet", "-hasPlayed", "YES", "-storeScene", "\(scene)"]
      app.launch()
      let shown: XCUIElement = switch scene {
      case 1, 3: app.buttons["legend-close"]
      case 4: app.buttons["colourOn.0"]
      case 5: app.buttons["save"]
      case 7: app.switches["isDroneEnabled"]
      case 8: app.buttons[isPad ? "take" : "Start recording"]
      default: app.buttons.firstMatch // 6: the formulas come as the page scrolls to them
      }
      XCTAssertTrue(shown.waitForExistence(timeout: 240), "scene \(scene) did not come") // for the iPad's last a film is made first
      if scene == 6 { sleep(20) }
      // Not in sight behind the patches and the recordings.
      let stop = app.buttons.matching(NSPredicate(format: "label == 'Stop'")).firstMatch
      for _ in 0..<60 where stop.exists && stop.value as? String == "Waiting for the speakers" { sleep(1) }
      sleep(25) // the app looks for its best moment for 15 s, and then holds it
      let screen = XCUIScreen.main.screenshot()
      if isPad { XCTAssertGreaterThan(screen.image.size.width, screen.image.size.height, "the iPad did not turn") }
      let picture = XCTAttachment(image: screen.image, quality: .original)
      picture.name = "\(scene)"
      picture.lifetime = .keepAlways
      add(picture)
    }
  }
}
