#if DEBUG && os(macOS)
import AppKit
import ChromaKit

/// For the Apple workflow, with `-checkOpening YES`: once the window is open, presses a key and
/// says on one line whether that changed the path, what the keyboard was on, and how far the
/// controls had scrolled. The path's formula once took the keyboard as the app opened (roadmap 2.59).
/// And on lines of their own whether the controls' pages fit, in windows from the smallest to a large one, and whether the
/// list of sounds opens at the one that plays (both roadmap 2.86).
@MainActor
enum OpeningCheck {
  static func run(_ synth: Synth, list: (Bool) -> Void) async {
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
    let opening = "opening: a key \(synth.formulas == before ? "leaves the path alone" : "changes the path to \(synth.formulas)"); the keyboard is on \(holder); scrolled \(scrolled)"
    let was = window.frame
    for width in [760.0, 900, 1180, 1440] {
      window.setContentSize(NSSize(width: width, height: 640))
      try? await Task.sleep(for: .seconds(1))
      say(tabs(in: window))
    }
    // As it was: the system keeps it for the next launch, and the widest reached onto the second screen that is tried then.
    window.setFrame(was, display: true)
    for patch in [Patch.inOrder.first, Patch.inOrder[Patch.inOrder.count / 2], Patch.inOrder.last].compactMap({ $0 }) {
      synth.load(patch)
      list(true)
      try? await Task.sleep(for: .seconds(4))
      say(row(of: patch, in: window.attachedSheet))
      if patch.id != Patch.inOrder.last?.id { list(false) } // the last stays, for the picture
      try? await Task.sleep(for: .seconds(1))
    }
    say(opening)
  }

  private static func scrollers(in view: NSView?) -> [NSScrollView] {
    guard let view else { return [] }
    return (view as? NSScrollView).map { [$0] } ?? view.subviews.flatMap { scrollers(in: $0) }
  }
  /// The controls' pages stand clear of the window's edge, each with room for its whole name.
  /// The last page was once cut off, and again on macOS 27, whose own control was wider than the one measured here.
  private static func tabs(in window: NSWindow) -> String {
    let all = SoundControls.Page.allCases.map(\.rawValue), wide = window.contentView?.bounds.width ?? 0
    let frames = all.compactMap { SoundControls.tabs[$0] }, end = frames.map(\.maxX).max() ?? 0
    let tight = all.filter { name in NSAttributedString(string: name, attributes: [.font: NSFont.systemFont(ofSize: 13, weight: .medium)]).size().width > (SoundControls.tabs[name]?.width ?? 0) }
    let start = frames.map(\.minX).min() ?? 0, isRight = frames.count == all.count && end <= wide - 16 && start >= wide - SoundControls.broad + 16 && tight.isEmpty
    return "tabs: \(isRight ? "all in the window" : "WRONG"), \(frames.count) from \(Int(start)) to \(Int(end)) of \(Int(wide)), too tight: \(tight)"
  }
  /// Whether the list shows the row of `patch`: the table has a row for each group's name and each patch.
  private static func row(of patch: Patch, in sheet: NSWindow?) -> String {
    func table(in view: NSView?) -> NSTableView? { (view as? NSTableView) ?? view?.subviews.lazy.compactMap { table(in: $0) }.first }
    guard let table = table(in: sheet?.contentView) else { return "list: WRONG, there is none" }
    var rows: [String] = []
    for group in Patch.grouped(Patch.shipped) { rows.append(group.group); rows += group.patches.map(\.id) }
    let at = rows.firstIndex(of: patch.id) ?? -1, seen = table.rows(in: table.visibleRect)
    let isRight = table.numberOfRows == rows.count && seen.contains(at)
    return "list: \(isRight ? "opens at" : "WRONG for") \(patch.name), row \(at) of \(rows.count) (the table has \(table.numberOfRows)), it shows \(seen.location) to \(seen.location + seen.length - 1)"
  }
  private static func say(_ words: String) { FileHandle.standardOutput.write(Data((words + "\n").utf8)) }
}
#endif
