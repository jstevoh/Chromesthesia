import XCTest

extension XCUIElement {
  /// Scrolls a list by a share of its height, with a finger that moves at once, as a person's does. From the middle
  /// of the rows, or in the margin beside them, where no control can have the finger.
  @MainActor
  func scroll(by share: CGFloat, inTheMargin: Bool = false) {
    let x = inTheMargin ? 0.02 : 0.5
    let start = coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.5)), end = coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.5 - share))
    start.press(forDuration: 0, thenDragTo: end, withVelocity: .default, thenHoldForDuration: 0.3)
  }
}
