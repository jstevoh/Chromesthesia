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
      // With the picture on another screen too, this is the same part of it, so that a point plays what is seen under it on both.
      let place = synth.showing.shape.map { ShowPlace.besideControls(shape: $0, in: space.size) } ?? CGRect(origin: .zero, size: space.size), size = place.size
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
      .frame(width: size.width, height: size.height)
      .contentShape(Rectangle())
      // A score is always read whole, from side to side: there is no scan to move.
      .gesture(drag(size).simultaneously(with: pinch), including: synth.mode == "score" ? .none : .all)
      .onTapGesture(count: 2) { if synth.mode != "score" { put(x: 0.5, y: 0.5); synth.binding("scanScale").wrappedValue = 1 } }
      .onChange(of: size, initial: true) { synth.shown(at: size) }
      .accessibilityElement()
      .accessibilityLabel("Picture: \(synth.picture.name)")
      .accessibilityIdentifier("stage")
      .accessibilityHint(synth.mode == "score" ? "Read as a score, from side to side" : "Drag to move the scan, pinch to size it")
      .position(x: place.midX, y: place.midY)
    }
    .ignoresSafeArea()
    .task(id: synth.isPlaying && synth.look.drifts) {
      while synth.isPlaying && synth.look.drifts, (try? await Task.sleep(for: .seconds(Look.driftSeconds))) != nil { withAnimation(.easeInOut(duration: 1.5)) { synth.driftOn() } }
    }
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
