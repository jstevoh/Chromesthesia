import CoreMIDI
import Synchronization
import XCTest

/// Another app on the same device: it sends knobs and keys to Chromesthesia, and listens to its notes.
private final class OtherApp: @unchecked Sendable {
  private var client = MIDIClientRef(), output = MIDIPortRef(), input = MIDIPortRef(), to = MIDIEndpointRef(), keyboard = MIDIEndpointRef()
  private let heard = Mutex<[UInt8: Int]>([:]) // by kind of message

  /// What the system's MIDI said, and whom it has: for a test that waited in vain.
  private(set) var said = "not asked"

  /// Asked again as long as the system's MIDI doesn't answer, as a simulator's at times doesn't just after it started.
  private func open() {
    let made = MIDIClientCreateWithBlock("Other app" as CFString, &client) { _ in }
    said = "client \(made)"
    guard made == noErr else { client = 0; return }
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
    if client == 0 { open() }
    defer { said += ", \(MIDIGetNumberOfSources()) sources and \(MIDIGetNumberOfDestinations()) destinations" }
    said = String(said.prefix { $0 != "," })
    to = (0..<MIDIGetNumberOfDestinations()).map { MIDIGetDestination($0) }.first(where: Self.isChromesthesia) ?? 0
    guard to != 0, let from = (0..<MIDIGetNumberOfSources()).map({ MIDIGetSource($0) }).first(where: Self.isChromesthesia) else { return false }
    return MIDIPortConnectSource(input, from, nil) == noErr
  }
  /// As a keyboard that is joined while the app runs.
  func joinsAKeyboard() { MIDISourceCreateWithProtocol(client, "Late keyboard" as CFString, ._1_0, &keyboard) }
  func send(_ status: UInt8, _ a: UInt8, _ b: UInt8) {
    var list = MIDIEventList(), word = 0x2000_0000 | UInt32(status) << 16 | UInt32(a) << 8 | UInt32(b)
    withUnsafeMutablePointer(to: &list) { list in
      _ = MIDIEventListAdd(list, MemoryLayout<MIDIEventList>.size, MIDIEventListInit(list, ._1_0), 0, 1, &word)
      MIDISendEventList(output, to, list)
    }
  }
  /// Start and so many seconds of a clock, each pulse dated for its moment.
  func lead(at bpm: Double, for seconds: Double) {
    var base = mach_timebase_info_data_t()
    mach_timebase_info(&base)
    let now = mach_absolute_time(), second = 1e9 * Double(base.denom) / Double(base.numer)
    for pulse in 0..<Int(seconds * bpm / 60 * 24) { system(pulse == 0 ? [0xfa, 0xf8] : [0xf8], at: now + UInt64((0.2 + Double(pulse) / bpm * 60 / 24) * second)) }
  }
  func system(_ statuses: [UInt8], at time: UInt64 = 0) {
    for status in statuses {
      var list = MIDIEventList(), word = 0x1000_0000 | UInt32(status) << 16
      withUnsafeMutablePointer(to: &list) { list in
        _ = MIDIEventListAdd(list, MemoryLayout<MIDIEventList>.size, MIDIEventListInit(list, ._1_0), time, 1, &word)
        MIDISendEventList(output, to, list)
      }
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
    app.launchArguments = ["--first-visit", "-hasPlayed", "YES", "-midi", ""] // the sound and the MIDI settings as on the first day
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
  /// The thread's run loop goes on meanwhile: without it the system never tells this process of an end that came late.
  private func wait(_ seconds: Double, until what: @autoclosure () -> String, _ done: () -> Bool) {
    let end = Date(timeIntervalSinceNow: seconds)
    while !done() { if Date() > end { return XCTFail("waited \(Int(seconds)) s until \(what())") }; RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.2)) }
  }
  private func has(_ value: String, _ element: XCUIElement) {
    wait(for: [expectation(for: NSPredicate(format: "value == %@", value), evaluatedWith: element)], timeout: 60)
  }

  func testMIDIWithAnotherApp() {
    let other = OtherApp()
    wait(60, until: "the other app sees Chromesthesia (\(other.said))") { other.findsTheApp() }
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

    other.joinsAKeyboard()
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
    keep("18-midi-out")
    play.tap()
    wait(60, until: "every note is let go of") { other.count(0x90) == other.count(0x80) }

    // Its own notes may come back that way, so keys from other apps count once it sends elsewhere.
    output.tap()
    XCTAssertTrue(app.buttons["Nothing"].waitForExistence(timeout: 60), "the menu did not open")
    app.buttons["Nothing"].tap()
    for note in [UInt8(60), 64, 67] { other.send(0x80, note, 0) }
    sleep(1)
    for note in [UInt8(62), 66, 69] { other.send(0x90, note, 100) } // D F♯ A
    // The tempo's rows came above the keyboard's, and on an iPhone a row below the sheet's edge isn't there at all.
    let list = app.collectionViews.firstMatch
    for _ in 0..<6 where !app.staticTexts["midi-key"].exists { list.scroll(by: 0.3, inTheMargin: true) }
    wait(for: [expectation(for: NSPredicate(format: "label == %@", "Key, D Pentatonic Major"), evaluatedWith: app.staticTexts["midi-key"])], timeout: 60)

    // Another app's clock leads this one: its Start plays, its tempo is told, its Stop stops.
    let leader = app.descendants(matching: .any)["midi-leader"].firstMatch
    for _ in 0..<6 where !leader.isHittable { list.scroll(by: -0.3, inTheMargin: true) }
    leader.tap()
    XCTAssertTrue(app.buttons["Other apps"].waitForExistence(timeout: 60), "the menu did not open")
    app.buttons["Other apps"].tap()
    XCTAssertTrue(app.staticTexts["midi-tempo"].waitForExistence(timeout: 60), "no tempo is told")
    other.lead(at: 100, for: 20)
    wait(for: [expectation(for: NSPredicate(format: "label == %@", "Its tempo, 100 BPM"), evaluatedWith: app.staticTexts["midi-tempo"])], timeout: 60)
    wait(for: [expectation(for: NSPredicate(format: "label == 'Stop'"), evaluatedWith: play)], timeout: 60)
    keep("20-midi-tempo")
    sleep(20) // until the last pulse is out
    other.system([0xfc])
    wait(for: [expectation(for: NSPredicate(format: "label == 'Play'"), evaluatedWith: play)], timeout: 60)

    let speed = app.buttons["knob-scanSpeed"]
    for _ in 0..<8 where !speed.isHittable { list.swipeUp(velocity: .slow) }
    XCTAssertEqual(speed.value as? String, "CC 16")
    speed.tap()
    has("Move it", speed)
    other.send(0xb0, 21, 64)
    has("CC 21", speed)
    keep("19-midi-knobs")
    let listening = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Late keyboard'")).firstMatch
    for _ in 0..<12 where !listening.exists { list.swipeUp(velocity: .slow) }
    XCTAssertTrue(listening.waitForExistence(timeout: 60), "a keyboard joined while the app runs is not seen")
  }
}
