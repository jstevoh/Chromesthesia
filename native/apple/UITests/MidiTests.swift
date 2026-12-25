import CoreMIDI
import Synchronization
import XCTest

/// Another app on the same device: it sends knobs and keys to Chromesthesia, and listens to its notes.
private final class OtherApp: @unchecked Sendable {
  private var client = MIDIClientRef(), output = MIDIPortRef(), input = MIDIPortRef(), to = MIDIEndpointRef()
  private let heard = Mutex<[UInt8: Int]>([:]) // by kind of message

  init() {
    MIDIClientCreateWithBlock("Other app" as CFString, &client) { _ in }
    MIDIOutputPortCreate(client, "Out" as CFString, &output)
    MIDIInputPortCreateWithProtocol(client, "In" as CFString, ._1_0, &input) { [weak self] list, _ in
      for packet in list.unsafeSequence() {
        let words = UnsafeRawPointer(packet).advanced(by: MemoryLayout<MIDIEventPacket>.offset(of: \.words)!)
        for k in 0..<Int(packet.pointee.wordCount) {
          let word = words.loadUnaligned(fromByteOffset: 4 * k, as: UInt32.self)
          if word >> 28 == 2 { self?.heard.withLock { $0[UInt8(word >> 16 & 0xf0), default: 0] += 1 } }
        }
      }
    }
  }
  deinit { MIDIClientDispose(client) }

  private static func isChromesthesia(_ end: MIDIEndpointRef) -> Bool {
    var name: Unmanaged<CFString>?
    return MIDIObjectGetStringProperty(end, kMIDIPropertyDisplayName, &name) == noErr && name?.takeRetainedValue() as String? == "Chromesthesia"
  }
  /// Whether the app shows both its ends to others.
  func findsTheApp() -> Bool {
    to = (0..<MIDIGetNumberOfDestinations()).map { MIDIGetDestination($0) }.first(where: Self.isChromesthesia) ?? 0
    guard to != 0, let from = (0..<MIDIGetNumberOfSources()).map({ MIDIGetSource($0) }).first(where: Self.isChromesthesia) else { return false }
    return MIDIPortConnectSource(input, from, nil) == noErr
  }
  func send(_ status: UInt8, _ a: UInt8, _ b: UInt8) {
    var list = MIDIEventList(), word = 0x2000_0000 | UInt32(status) << 16 | UInt32(a) << 8 | UInt32(b)
    withUnsafeMutablePointer(to: &list) { list in
      _ = MIDIEventListAdd(list, MemoryLayout<MIDIEventList>.size, MIDIEventListInit(list, ._1_0), 0, 1, &word)
      MIDISendEventList(output, to, list)
    }
  }
  func count(_ kind: UInt8) -> Int { heard.withLock { $0[kind] ?? 0 } }
}

/// Knobs, keys and notes between this app and another, through the system's own MIDI.
@MainActor
final class MidiTests: XCTestCase {
  private let app = XCUIApplication()

  override func setUp() async throws {
    continueAfterFailure = false
    app.launchArguments = ["-midi", ""] // its settings as on the first day
    app.launch()
    XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180), "the app did not open")
  }
  override func tearDown() async throws { if (testRun?.totalFailureCount ?? 0) > 0 { keep("6-failed-midi") } }

  private func keep(_ name: String) {
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }
  private func wait(_ seconds: Double, until what: String, _ done: () -> Bool) {
    let end = Date(timeIntervalSinceNow: seconds)
    while !done() { if Date() > end { return XCTFail("waited \(Int(seconds)) s until \(what)") }; usleep(200_000) }
  }
  private func has(_ value: String, _ element: XCUIElement) {
    wait(for: [expectation(for: NSPredicate(format: "value == %@", value), evaluatedWith: element)], timeout: 60)
  }

  /// TEMPORARY. Opens the app and its MIDI page until the page takes long, or for 26 minutes.
  func testStall() throws {
    continueAfterFailure = true // a look at the screen that takes too long is not what this is after
    let other = OtherApp(), end = Date(timeIntervalSinceNow: 26 * 60), mark = URL(filePath: "/tmp/chromesthesia-tapped")
    var times: [Double] = []
    // The drone's page by turns, to tell a slow Mac from a slow MIDI page.
    let pages = [("MIDI", "midi-output"), ("Drone", "drone-preset")]
    while Date() < end, times.last ?? 0 < 60 {
      app.launch()
      XCTAssertTrue(app.buttons["play"].waitForExistence(timeout: 180), "the app did not open")
      wait(60, until: "the other app sees Chromesthesia") { other.findsTheApp() }
      app.buttons["sound"].tap()
      let volume = app.sliders["volume"]
      XCTAssertTrue(volume.waitForExistence(timeout: 60), "the controls did not open")
      for data in stride(from: UInt8(40), through: 102, by: 2) { other.send(0xb0, 7, data) }
      has("80 %", volume)
      let from = Date(), (page, first) = pages[times.count % 2]
      try Data().write(to: mark)
      app.buttons[page].tap()
      let there = app.descendants(matching: .any)[first].firstMatch.waitForExistence(timeout: 90)
      try FileManager.default.removeItem(at: mark)
      times.append(Date().timeIntervalSince(from))
      let said = "opening \(times.count), \(page): \(Int(times.last! * 10)) tenths of a second, there \(there)\n"
      let log = try FileHandle(forWritingTo: URL(filePath: "/tmp/chromesthesia-times"))
      try log.seekToEnd(); try log.write(contentsOf: Data(said.utf8)); try log.close()
    }
  }

  func testMIDIWithAnotherApp() {
    let other = OtherApp()
    wait(60, until: "the other app sees Chromesthesia") { other.findsTheApp() }
    if !app.sliders["volume"].exists { app.buttons["sound"].tap() }
    let volume = app.sliders["volume"]
    XCTAssertTrue(volume.waitForExistence(timeout: 60), "the controls did not open")
    XCTAssertEqual(volume.value as? String, "50 %")
    other.send(0xb0, 7, 20) // far from the volume's 50 %: nothing moves
    other.send(0xb0, 7, 30)
    sleep(2)
    XCTAssertEqual(volume.value as? String, "50 %", "the volume jumped to the knob")
    for data in stride(from: UInt8(40), through: 102, by: 2) { other.send(0xb0, 7, data) }
    has("80 %", volume)

    app.buttons["MIDI"].tap()
    let output = app.descendants(matching: .any)["midi-output"].firstMatch
    XCTAssertTrue(output.waitForExistence(timeout: 60), "no MIDI page")
    output.tap()
    XCTAssertTrue(app.buttons["Other apps"].waitForExistence(timeout: 60), "the menu did not open")
    app.buttons["Other apps"].tap()
    let play = app.buttons[app.buttons["sheet-play"].exists ? "sheet-play" : "play"]
    play.tap()
    wait(60, until: "the other app hears notes") { other.count(0x90) > 10 }
    wait(for: [expectation(for: NSPredicate(format: "label == 'Stop'"), evaluatedWith: play)], timeout: 60)
    for note in [UInt8(60), 64, 67] { other.send(0x90, note, 100) } // C E G
    keep("15-midi-out")
    play.tap()
    wait(60, until: "every note is let go of") { other.count(0x90) == other.count(0x80) }

    // Its own notes may come back that way, so keys from other apps count once it sends elsewhere.
    output.tap()
    XCTAssertTrue(app.buttons["Nothing"].waitForExistence(timeout: 60), "the menu did not open")
    app.buttons["Nothing"].tap()
    for note in [UInt8(60), 64, 67] { other.send(0x80, note, 0) }
    sleep(1)
    for note in [UInt8(62), 66, 69] { other.send(0x90, note, 100) } // D F♯ A
    wait(for: [expectation(for: NSPredicate(format: "label == %@", "Key, D Pentatonic Major"), evaluatedWith: app.staticTexts["midi-key"])], timeout: 60)

    let speed = app.buttons["knob-scanSpeed"], list = app.collectionViews.firstMatch
    for _ in 0..<8 where !speed.isHittable { list.swipeUp(velocity: .slow) }
    XCTAssertEqual(speed.value as? String, "CC 16")
    speed.tap()
    has("Move it", speed)
    other.send(0xb0, 21, 64)
    has("CC 21", speed)
    keep("16-midi-knobs")
  }
}
