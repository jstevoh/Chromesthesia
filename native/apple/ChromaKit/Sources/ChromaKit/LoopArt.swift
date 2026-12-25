import CoreGraphics

/// How the loops of landscape mode are drawn, on the screen and on a film: a light line with a
/// dark one under it, to be seen on any picture.
public enum LoopArt {
  public static let lines: [(light: Double, alpha: Double, width: Double)] = [(0, 0.28, 3.5), (1, 0.75, 1.25)]

  /// A path that jumps, as a line that starts again at the left does, is not drawn across the jump.
  public static func path(_ loop: [SIMD2<Double>], _ size: CGSize) -> CGPath? {
    guard let last = loop.last else { return nil }
    let path = CGMutablePath()
    func place(_ p: SIMD2<Double>) -> CGPoint { CGPoint(x: p.x * size.width, y: p.y * size.height) }
    path.move(to: place(last))
    var before = last
    for next in loop {
      let step = next - before
      if max(abs(step.x), abs(step.y)) > 0.2 { path.move(to: place(next)) } else { path.addLine(to: place(next)) }
      before = next
    }
    return path
  }
}
