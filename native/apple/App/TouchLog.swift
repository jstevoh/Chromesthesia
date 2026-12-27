#if DEBUG && os(iOS)
import OSLog
import UIKit

/// For the UI tests, and only in a debug build: every touch as the app gets it, how late, what it lands on and what its
/// recognizers make of it. A tap that did nothing leaves no trace otherwise. use-app.sh prints those of a test that failed.
/// In a simulator the tests can also read how many touches have ended, and how long the app saw the last one: `turn` in PlayTests.
enum TouchLog {
  @MainActor static var ended = 0, began = 0.0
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
    let now = ProcessInfo.processInfo.systemUptime
    for (touch, place, phase, late) in before {
      if touch.phase == .began { TouchLog.began = now }
      if touch.phase == .ended {
        TouchLog.ended += 1
        #if targetEnvironment(simulator)
        try? "\(TouchLog.ended) \(Int((now - TouchLog.began) * 1000))".write(toFile: "/tmp/chromesthesia-touch-\(ProcessInfo.processInfo.environment["SIMULATOR_UDID"] ?? "")", atomically: true, encoding: .utf8)
        #endif
      }
      let made = (touch.gestureRecognizers ?? []).map { "\(type(of: $0)):\($0.state.rawValue)" }.joined(separator: " ")
      var view = touch.view, scroll = ""
      while let one = view { if let list = one as? UIScrollView { scroll += " [\(type(of: list)) y \(Int(list.contentOffset.y)) drag \(list.isDragging) slow \(list.isDecelerating)]" }; view = one.superview }
      TouchLog.log.notice("phase \(phase) at \(Int(place.x)),\(Int(place.y)) late \(late) ms on \(touch.view.map { "\(type(of: $0))" } ?? "nothing", privacy: .public)\(scroll, privacy: .public) \(made.prefix(700), privacy: .public)")
    }
  }
}
#endif
