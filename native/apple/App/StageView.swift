import ChromaKit
import SwiftUI

/// The picture, with the scan points on it. Drag to move the scan, pinch to size it, and tap
/// twice to put it back.
struct StageView: View {
  @Environment(Synth.self) private var synth
  @State private var dragFrom: CGPoint?
  @State private var pinchFrom: Double?

  var body: some View {
    GeometryReader { space in
      let size = space.size
      ZStack {
        if let live = synth.picture.live {
          LiveStage(live: live).id(synth.picture.id)
        } else if let image = synth.picture.image(for: size.width / max(1, size.height)) {
          Image(decorative: image, scale: 1)
            .resizable().scaledToFill()
            .modifier(Filtered(filter: synth.look.filter))
            .frame(width: size.width, height: size.height).clipped()
        }
        Color.black.opacity(synth.isPlaying ? 0 : 0.25).animation(.easeInOut(duration: 0.4), value: synth.isPlaying)
        PointsView()
      }
      .contentShape(Rectangle())
      .gesture(drag(size).simultaneously(with: pinch))
      .onTapGesture(count: 2) { put(x: 0.5, y: 0.5); synth.binding("scanScale").wrappedValue = 1 }
      .onChange(of: size, initial: true) { synth.shown(at: size) }
    }
    .ignoresSafeArea()
    .task(id: synth.isPlaying && synth.look.drifts) {
      while synth.isPlaying && synth.look.drifts, (try? await Task.sleep(for: .seconds(Look.driftSeconds))) != nil { withAnimation(.easeInOut(duration: 1.5)) { synth.driftOn() } }
    }
    .accessibilityElement()
    .accessibilityLabel("Picture: \(synth.picture.name)")
    .accessibilityIdentifier("stage")
    .accessibilityHint("Drag to move the scan, pinch to size it")
  }

  private func put(x: Double, y: Double) {
    synth.binding("scanCenterX").wrappedValue = x
    synth.binding("scanCenterY").wrappedValue = y
  }
  private func drag(_ size: CGSize) -> some Gesture {
    DragGesture(minimumDistance: 8).onChanged { move in
      let from = dragFrom ?? CGPoint(x: synth.binding("scanCenterX").wrappedValue, y: synth.binding("scanCenterY").wrappedValue)
      dragFrom = from
      put(x: from.x + move.translation.width / size.width, y: from.y + move.translation.height / size.height)
    }.onEnded { _ in dragFrom = nil }
  }
  private var pinch: some Gesture {
    MagnifyGesture().onChanged { move in
      let from = pinchFrom ?? synth.binding("scanScale").wrappedValue
      pinchFrom = from
      synth.binding("scanScale").wrappedValue = min(3, max(0.1, from * move.magnification))
    }.onEnded { _ in pinchFrom = nil }
  }
}

/// The points and the notes they play. Drawn at the screen's own rate while it plays, and
/// nothing else on the screen is redrawn with it.
private struct PointsView: View {
  @Environment(Synth.self) private var synth
  @Environment(\.accessibilityReduceMotion) private var still
  @State private var trails = Trails()
  /// What was drawn a moment ago. Not watched: it changes with every drawing.
  private final class Trails { var art = PointArt() }

  var body: some View {
    TimelineView(.animation(minimumInterval: still ? 0.25 : nil, paused: !synth.isPlaying)) { now in
      // The time is part of what it draws by. Without it every drawing looks the same to SwiftUI,
      // which then left the first one standing while the sound went on.
      let time = now.date.timeIntervalSinceReferenceDate
      Canvas { context, size in
        guard synth.isPlaying, synth.draws(at: time) else { return }
        let points = synth.engine.points(), style = synth.style
        for mark in trails.art.marks(points, in: size, at: time, style) { draw(mark, in: &context) }
        if style.points && style.names { for point in points { name(point, in: &context, size) } }
      }
    }
    .allowsHitTesting(false)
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

  private func name(_ point: ScanPoint, in context: inout GraphicsContext, _ size: CGSize) {
    guard let hertz = point.hertz else { return }
    let at = CGPoint(x: point.x * size.width, y: point.y * size.height)
    let name = context.resolve(Text(Note.name(hertz: hertz)).font(.caption2.monospaced().weight(.semibold)).foregroundStyle(.white))
    let words = name.measure(in: size), above = at.y > 40
    let box = CGRect(x: min(size.width - words.width - 14, max(2, at.x - words.width / 2 - 6)), y: above ? at.y - 32 : at.y + 14, width: words.width + 12, height: 18)
    context.fill(Path(roundedRect: box, cornerRadius: 6), with: .color(.black.opacity(0.7)))
    context.draw(name, at: CGPoint(x: box.midX, y: box.midY))
  }
}
