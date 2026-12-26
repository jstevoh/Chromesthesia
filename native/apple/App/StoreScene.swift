#if DEBUG
import ChromaKit
import SwiftUI

/// Sets the app up for one of the App Store's pictures, with `-storeScene 1` to 8 (roadmap 2.06). The numbers are
/// those of the store page's draft. 2, the camera, needs a real iPhone. store-pictures.sh takes the pictures.
@MainActor
enum StoreScene: Int {
  case play = 1, score = 3, color, browser, path, drone, record

  /// What the points are drawn from once the picture stands still.
  private(set) static var held: Scan?

  static func show(_ synth: Synth, _ recorder: Recorder, open: (MainView.Sheet?, SoundControls.Page) -> Void) async {
    guard let scene = StoreScene(rawValue: UserDefaults.standard.integer(forKey: "storeScene")) else { return }
    let (picture, patch) = scene.set
    if let picture = Picture.demos.first(where: { $0.name == picture }) { synth.show(picture) }
    if let patch = Patch.shipped.first(where: { $0.name == patch }) { synth.load(patch) }
    synth.play()
    switch scene {
    case .play, .score, .color, .browser, .path: break
    case .drone: if let drone = Drone.shipped.first { synth.play(drone); synth.isDroneOn.wrappedValue = true }
    case .record: if hasRoomForTakes { recorder.export(.film, seconds: 5, shape: .tall) }
    }
    let sheet: MainView.Sheet? = switch scene { case .play, .score: nil; case .browser: .patches; case .record: .record; default: .sound }
    let page: SoundControls.Page = switch scene { case .drone: .drone; default: .sound }
    open(sheet, page)
    while scene == .record, hasRoomForTakes, recorder.takes.isEmpty, recorder.trouble == nil { try? await Task.sleep(for: .seconds(0.5)) }
    // The formulas are the last on their page, whose rows are made as they come near.
    for _ in 0..<6 where scene == .path { try? await Task.sleep(for: .seconds(1)); scrollDown() }
    #if os(macOS)
    try? await Task.sleep(for: .seconds(4))
    NSApp.activate()
    let window = NSApp.windows.first { $0.isVisible && $0.sheetParent == nil && $0.canBecomeMain }
    window?.setContentSize(NSSize(width: 1180, height: 760))
    #endif
    for _ in 0..<120 where synth.isWaiting { try? await Task.sleep(for: .seconds(0.5)) }
    // The moment with the most notes out of 15 seconds, and then it stands still: GitHub's Mac needs seconds for a picture.
    // A score's line stands clear of an iPhone's clock and of the legend.
    let sounding = { (scan: Scan) in scan.points.count(where: { $0.hertz != nil }) }, until = ContinuousClock.now + .seconds(15)
    var best: Scan?
    while ContinuousClock.now < until {
      try? await Task.sleep(for: .seconds(0.1))
      let scan = synth.engine.scan()
      if scene == .score, !(0.6...0.68).contains(scan.playhead ?? 0) { continue }
      if best.map({ sounding(scan) > sounding($0) }) ?? true { best = scan }
    }
    held = best
    #if os(macOS)
    try? await Task.sleep(for: .seconds(2))
    FileHandle.standardOutput.write(Data("store scene \(scene.rawValue) in window \(window?.windowNumber ?? 0)\n".utf8))
    #endif
  }

  /// An iPhone's sheet ends above the recordings, and its controls are gray while a film is made.
  private static var hasRoomForTakes: Bool {
    #if os(macOS)
    true
    #else
    UIDevice.current.userInterfaceIdiom == .pad
    #endif
  }

  /// Which picture and patch. Each scene has another picture where there are enough.
  private var set: (picture: String, patch: String) {
    switch self {
    case .play: ("Night City", "First Light")
    case .score: ("Lake at Dusk", "Night Score")
    case .color: ("Rose Window", "Stained Glass Band")
    case .browser: ("Meadow", "Crystal Lattice")
    case .path: ("Aurora", "First Light")
    case .drone: ("Lake at Dusk", "First Light")
    case .record: ("Night City", "First Light")
    }
  }

  #if os(macOS)
  private static func scrollDown() {
    func lists(in view: NSView?) -> [NSScrollView] { (view as? NSScrollView).map { [$0] } ?? view?.subviews.flatMap { lists(in: $0) } ?? [] }
    for list in NSApp.windows.flatMap({ lists(in: $0.contentView) }) {
      guard let page = list.documentView, page.frame.height > list.contentView.bounds.height else { continue }
      page.scroll(NSPoint(x: 0, y: page.isFlipped ? page.frame.height - list.contentView.bounds.height : 0))
    }
  }
  #else
  private static func scrollDown() {
    func lists(in view: UIView) -> [UIScrollView] { (view as? UICollectionView).map { [$0] } ?? view.subviews.flatMap { lists(in: $0) } }
    for list in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).flatMap(\.windows).flatMap({ lists(in: $0) }) {
      let end = list.contentSize.height + list.adjustedContentInset.bottom - list.bounds.height
      if end > 0 { list.setContentOffset(CGPoint(x: 0, y: end), animated: false) }
    }
  }
  #endif
}
#endif
