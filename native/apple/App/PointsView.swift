import ChromaKit
import SwiftUI

/// The points and the notes they play. Drawn at the screen's own rate while it plays, and
/// nothing else on the screen is redrawn with it.
struct PointsView: View {
  /// On another screen, where they are drawn larger and with what was chosen for it.
  var isOnWall = false
  @Environment(Synth.self) private var synth
  @Environment(\.accessibilityReduceMotion) private var still
  @State private var trails = Trails()
  /// Where the picture starts in the window.
  @State private var corner = CGPoint.zero
  /// What was drawn a moment ago. Not watched: it changes with every drawing.
  private final class Trails { var art = PointArt() }

  var body: some View {
    TimelineView(.animation(minimumInterval: still ? 0.25 : nil, paused: !synth.isPlaying)) { now in
      // The time is part of what it draws by. Without it every drawing looks the same to SwiftUI,
      // which then left the first one standing while the sound went on.
      let time = now.date.timeIntervalSinceReferenceDate
      Canvas { context, whole in
        guard synth.isPlaying, isOnWall ? synth.showing.draws() : synth.draws(at: time) else { return }
        let scale = isOnWall ? ShowPlace.scale(of: whole) : 1, size = CGSize(width: whole.width / scale, height: whole.height / scale)
        context.scaleBy(x: scale, y: scale)
        let scan = synth.engine.scan(), style = isOnWall ? synth.showing.style(from: synth.style) : synth.style
        for mark in trails.art.marks(scan.points, in: size, at: time, style, playhead: scan.playhead) { draw(mark, in: &context) }
        func words(_ name: String) -> GraphicsContext.ResolvedText { context.resolve(Text(name).font(.caption2.monospaced().weight(.semibold)).foregroundStyle(.white)) }
        let clear = isOnWall ? [] : synth.clear.values.map { $0.offsetBy(dx: -corner.x, dy: -corner.y).insetBy(dx: -4, dy: -4) }
        for (name, box) in trails.art.names(scan.points, in: size, clear: clear, style, playhead: scan.playhead, width: { words($0).measure(in: size).width }) {
          context.fill(Path(roundedRect: box, cornerRadius: 6), with: .color(.black.opacity(0.7)))
          context.draw(words(name), at: CGPoint(x: box.midX, y: box.midY))
        }
      }
    }
    .allowsHitTesting(false)
    .onGeometryChange(for: CGPoint.self) { $0.frame(in: .global).origin } action: { corner = $0 }
  }

  private func draw(_ mark: PointArt.Mark, in context: inout GraphicsContext) {
    func circle(_ at: CGPoint, _ r: Double) -> CGRect { CGRect(x: at.x - r, y: at.y - r, width: 2 * r, height: 2 * r) }
    let colour = Color(mark.colour).opacity(mark.alpha)
    switch mark.shape {
    case .line(let points, let width):
      context.stroke(Path { $0.addLines(points) }, with: .color(colour), style: StrokeStyle(lineWidth: width, lineJoin: .round))
    case .dots(let points, let radius):
      context.fill(Path { path in for at in points { path.addEllipse(in: circle(at, radius)) } }, with: .color(colour))
    case .ring(let at, let radius, let width):
      context.stroke(Path(ellipseIn: circle(at, radius)), with: .color(colour), lineWidth: width)
    case .glow(let at, let radius):
      context.fill(Path(ellipseIn: circle(at, radius)), with: .radialGradient(Gradient(colors: [colour, Color(mark.colour).opacity(0)]), center: at, startRadius: 0, endRadius: radius))
    }
  }
}
