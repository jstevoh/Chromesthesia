#if DEBUG && os(macOS)
import AppKit

/// For the Apple workflow, with `-checkOpening YES`: once the window is open, presses a key and
/// says on one line whether that changed the path, what the keyboard was on, and how far the
/// controls had scrolled, and on another whether the pages fit in the window. The path's formula once took the keyboard as the app opened (roadmap 2.59).
@MainActor
enum OpeningCheck {
  static func run(_ synth: Synth) async {
    guard UserDefaults.standard.bool(forKey: "checkOpening") else { return }
    NSApp.activate()
    for _ in 0..<60 where NSApp.keyWindow == nil { try? await Task.sleep(for: .seconds(0.5)) }
    try? await Task.sleep(for: .seconds(4)) // the focus and the scrolling come after the window
    guard let window = NSApp.keyWindow else { return say("opening: no window has the keyboard, so nothing was measured") }
    let holder = window.firstResponder.map { String(describing: type(of: $0)) } ?? "nothing"
    let scrolled = scrollers(in: window.contentView).map { Int($0.documentVisibleRect.minY.rounded()) }, before = synth.formulas
    let key = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, characters: "9", charactersIgnoringModifiers: "9", isARepeat: false, keyCode: 25)
    if let key { NSApp.sendEvent(key) }
    try? await Task.sleep(for: .seconds(1))
    let edges = tabs(in: window.contentView).map { $0.convert($0.bounds, to: nil).maxX }
    say("tabs: \(edges.isEmpty ? "none found" : edges.allSatisfy { $0 <= window.frame.width - 8 } ? "all in the window" : "cut off"), they end at \(edges.map { Int($0) }) of \(Int(window.frame.width))")
    say("opening: a key \(synth.formulas == before ? "leaves the path alone" : "changes the path to \(synth.formulas)"); the keyboard is on \(holder); scrolled \(scrolled)")
  }

  private static func scrollers(in view: NSView?) -> [NSScrollView] {
    guard let view else { return [] }
    return (view as? NSScrollView).map { [$0] } ?? view.subviews.flatMap { scrollers(in: $0) }
  }
  /// The controls' pages, whose last was cut off by the window once there were six (roadmap 2.86).
  private static func tabs(in view: NSView?) -> [NSSegmentedControl] {
    guard let view else { return [] }
    return (view as? NSSegmentedControl).map { [$0] } ?? view.subviews.flatMap { tabs(in: $0) }
  }
  private static func say(_ words: String) { FileHandle.standardOutput.write(Data((words + "\n").utf8)) }
}
#endif
