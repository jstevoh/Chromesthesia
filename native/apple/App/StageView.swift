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
            .frame(width: size.width, height: size.height).clipped()
        }
        Color.black.opacity(synth.isPlaying ? 0 : 0.25).animation(.easeInOut(duration: 0.4), value: synth.isPlaying)
        PointsView()
      }
      .contentShape(Rectangle())
      // A score is always read whole, from side to side: there is no scan to move.
      .gesture(drag(size).simultaneously(with: pinch), including: synth.mode == "score" ? .none : .all)
      .onTapGesture(count: 2) { if synth.mode != "score" { put(x: 0.5, y: 0.5); synth.binding("scanScale").wrappedValue = 1 } }
      .onChange(of: size, initial: true) { synth.shown(at: size) }
    }
    .ignoresSafeArea()
    .accessibilityElement()
    .accessibilityLabel("Picture: \(synth.picture.name)")
    .accessibilityIdentifier("stage")
    .accessibilityHint(synth.mode == "score" ? "Read as a score, from side to side" : "Drag to move the scan, pinch to size it")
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

  var body: some View {
    TimelineView(.animation(minimumInterval: still ? 0.25 : nil, paused: !synth.isPlaying)) { now in
      // The time is part of what it draws by. Without it every drawing looks the same to SwiftUI,
      // which then left the first one standing while the sound went on.
      let time = now.date.timeIntervalSinceReferenceDate
      Canvas { context, size in
        guard synth.isPlaying, synth.draws(at: time) else { return }
        let scan = synth.engine.scan()
        if let playhead = scan.playhead { draw(playhead: playhead * size.width, in: context, size) }
        for point in scan.points { // the loops of landscape mode, under all the points
          guard let path = LoopArt.path(point.loop, size) else { continue }
          for line in LoopArt.lines { context.stroke(Path(path), with: .color(Color(white: line.light).opacity(line.alpha)), style: StrokeStyle(lineWidth: line.width, lineJoin: .round)) }
        }
        for point in scan.points { draw(point, beside: scan.playhead != nil, in: &context, size) }
      }
    }
    .allowsHitTesting(false)
  }

  /// Where a score is read: a bright line with a dark edge, to be seen on any picture.
  private func draw(playhead x: Double, in context: GraphicsContext, _ size: CGSize) {
    context.fill(Path(CGRect(x: x - 2, y: 0, width: 4, height: size.height)), with: .color(.black.opacity(0.35)))
    context.fill(Path(CGRect(x: x - 1, y: 0, width: 2, height: size.height)), with: .color(.white.opacity(0.9)))
  }
  /// `beside`: its name stands to the right of it, clear of the line that a score is read by.
  private func draw(_ point: ScanPoint, beside: Bool, in context: inout GraphicsContext, _ size: CGSize) {
    let at = CGPoint(x: point.x * size.width, y: point.y * size.height)
    func circle(_ r: Double) -> Path { Path(ellipseIn: CGRect(x: at.x - r, y: at.y - r, width: 2 * r, height: 2 * r)) }
    guard let hertz = point.hertz else {
      context.stroke(circle(4), with: .color(.white.opacity(0.55)), lineWidth: 1.5)
      return
    }
    context.fill(circle(26), with: .radialGradient(Gradient(colors: [.white.opacity(0.55), .white.opacity(0)]), center: at, startRadius: 3, endRadius: 26))
    context.fill(circle(6), with: .color(.white))
    context.stroke(circle(6), with: .color(.black.opacity(0.35)), lineWidth: 1)
    let name = context.resolve(Text(Note.name(hertz: hertz)).font(.caption2.monospaced().weight(.semibold)).foregroundStyle(.white))
    let words = name.measure(in: size), above = at.y > 40
    let box = beside
      ? CGRect(x: at.x + words.width + 26 > size.width ? at.x - words.width - 24 : at.x + 12, y: at.y - 9, width: words.width + 12, height: 18)
      : CGRect(x: min(size.width - words.width - 14, max(2, at.x - words.width / 2 - 6)), y: above ? at.y - 32 : at.y + 14, width: words.width + 12, height: 18)
    context.fill(Path(roundedRect: box, cornerRadius: 6), with: .color(.black.opacity(0.7)))
    context.draw(name, at: CGPoint(x: box.midX, y: box.midY))
  }
}
