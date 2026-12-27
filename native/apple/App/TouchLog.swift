#if DEBUG && os(iOS)
import OSLog
import UIKit

/// For the UI tests, and only in a debug build: every touch as the app gets it, how late, what it lands on and what its
/// recognizers make of it. A tap that did nothing leaves no trace otherwise. use-app.sh prints those of a test that failed.
enum TouchLog {
  static let log = Logger(subsystem: "org.omnibrains.chromesthesia", category: "touch")
  @MainActor static func start() {
    guard let old = class_getInstanceMethod(UIApplication.self, #selector(UIApplication.sendEvent(_:))), let new = class_getInstanceMethod(UIApplication.self, #selector(UIApplication.loggedSend(_:))) else { return }
    method_exchangeImplementations(old, new)
  }
}
extension UIApplication {
  @objc func loggedSend(_ event: UIEvent) {
    let touches = (event.allTouches ?? []).filter { $0.phase != .moved && $0.phase != .stationary }
    let before = touches.map { ($0, $0.location(in: nil), $0.phase.rawValue, Int((ProcessInfo.processInfo.systemUptime - $0.timestamp) * 1000)) }
    loggedSend(event)
    for (touch, place, phase, late) in before {
      let made = (touch.gestureRecognizers ?? []).map { "\(type(of: $0)):\($0.state.rawValue)" }.joined(separator: " ")
      var view = touch.view, scroll = ""
      while let one = view { if let list = one as? UIScrollView { scroll += " [\(type(of: list)) y \(Int(list.contentOffset.y)) drag \(list.isDragging) slow \(list.isDecelerating)]" }; view = one.superview }
      TouchLog.log.notice("phase \(phase) at \(Int(place.x)),\(Int(place.y)) late \(late) ms on \(touch.view.map { "\(type(of: $0))" } ?? "nothing", privacy: .public)\(scroll, privacy: .public) \(made.prefix(700), privacy: .public)")
    }
  }
}
#endif
