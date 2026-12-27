import AVFoundation
import ChromaKit
import SwiftUI

/// A video or the camera, filling the screen as a still picture does.
struct LiveStage: View {
  @Environment(Synth.self) private var synth
  @Environment(\.scenePhase) private var phase
  let live: any LivePicture
  /// A new filter makes a new view, and the old one may leave after that has come.
  @State private var id = UUID()

  var body: some View {
    LayerView { layer }
      .id((live as? Movie).map { ObjectIdentifier($0.player) }) // a new player after the system's audio service restarted
      .modifier(Filtered(filter: synth.look.filter))
      .allowsHitTesting(false)
      .onChange(of: [synth.isPlaying, phase == .background], initial: true) { follow() }
      .onChange(of: synth.binding("volume").wrappedValue, initial: true) { _, volume in (live as? Movie)?.volume = volume }
      #if os(iOS)
      .onDisappear { Awake.stays(false, for: "video \(id)") }
      #endif
  }

  private var layer: CALayer {
    if let camera = live as? Camera { return camera.preview }
    let layer = AVPlayerLayer(player: (live as? Movie)?.player)
    layer.videoGravity = .resizeAspectFill
    return layer
  }

  private func follow() {
    #if os(iOS)
    live.follow(playing: synth.isPlaying, seen: phase != .background)
    // Nobody touches a phone that watches: it must not fall asleep.
    Awake.stays(synth.isPlaying, for: "video \(id)")
    #else
    live.follow(playing: synth.isPlaying, seen: true)
    #endif
  }
}

/// A Core Animation layer in SwiftUI, as large as its view.
#if os(iOS)
struct LayerView: UIViewRepresentable {
  let layer: () -> CALayer
  func makeUIView(context: Context) -> Holder { Holder(layer()) }
  func updateUIView(_ view: Holder, context: Context) {}

  final class Holder: UIView {
    private let held: CALayer
    init(_ held: CALayer) { self.held = held; super.init(frame: .zero); layer.addSublayer(held); clipsToBounds = true }
    required init?(coder: NSCoder) { nil }
    override func layoutSubviews() { super.layoutSubviews(); held.fill(bounds) }
  }
}
#else
struct LayerView: NSViewRepresentable {
  let layer: () -> CALayer
  func makeNSView(context: Context) -> Holder { Holder(layer()) }
  func updateNSView(_ view: Holder, context: Context) {}

  final class Holder: NSView {
    private let held: CALayer
    init(_ held: CALayer) { self.held = held; super.init(frame: .zero); wantsLayer = true; layer?.addSublayer(held); layer?.masksToBounds = true }
    required init?(coder: NSCoder) { nil }
    override func layout() { super.layout(); held.fill(bounds) }
  }
}
#endif

private extension CALayer {
  /// At once: a layer left to itself glides to its new size, and the points would wait for it.
  func fill(_ bounds: CGRect) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    frame = bounds
    CATransaction.commit()
  }
}

/// What a video or the camera needs at hand, above the bar with Play.
struct LiveBar: View {
  @Environment(Synth.self) private var synth

  /// A clip in the camera's place has no place to go to in it (StoreFilm.swift).
  private var isCamera: Bool {
    #if DEBUG
    StoreFilm.clip != nil
    #else
    false
    #endif
  }

  var body: some View {
    if isCamera {}
    else if let movie = synth.picture.live as? Movie { bar(MovieBar(movie: movie)) }
    else if let camera = synth.picture.live as? Camera, camera.hasOthers || camera.note != nil { bar(CameraBar(camera: camera)) }
    else if synth.isPlaying, ProcessInfo.processInfo.arguments.contains("--measure-video") {
      // For the UI test: do the points still move?
      TimelineView(.periodic(from: .now, by: 0.5)) { now in
        Text(verbatim: "at \(now.date.timeIntervalSinceReferenceDate) drawn \(synth.drawings) sound \(synth.played)").font(.system(size: 6)).foregroundStyle(.white).accessibilityIdentifier("points-drawn")
      }
    }
  }
  private func bar(_ content: some View) -> some View {
    content.buttonStyle(.plain).foregroundStyle(.white).padding(.horizontal, 8).frame(maxWidth: 560).modifier(Glass())
  }
}

private struct MovieBar: View {
  @Environment(Synth.self) private var synth
  @Bindable var movie: Movie

  var body: some View {
    HStack(spacing: 4) {
      if ProcessInfo.processInfo.arguments.contains("--measure-video") { pace }
      Text(words(movie.seconds)).font(.caption.monospacedDigit()).frame(minWidth: 40).accessibilityHidden(true)
      Slider(value: Binding { movie.seconds } set: { movie.go(to: $0) }, in: 0...movie.length).tint(.lilac)
        .accessibilityLabel("Place in the video").accessibilityValue("\(words(movie.seconds)) of \(words(movie.length))").accessibilityIdentifier("movie-place")
      Menu {
        Button("Start the Loop Here", systemImage: "arrow.right.to.line") { movie.loopStartsHere() }
        Button("End the Loop Here", systemImage: "arrow.left.to.line") { movie.loopEndsHere() }
        Button("Loop the Whole Video", systemImage: "repeat") { movie.loopsAll() }.disabled(movie.loop == 0...movie.length)
      } label: { icon("repeat").foregroundStyle(movie.loop == 0...movie.length ? Color.white : .lilac) }
      .menuStyle(.button).menuIndicator(.hidden).fixedSize()
      .accessibilityLabel("Loop").accessibilityValue("\(words(movie.loop.lowerBound)) to \(words(movie.loop.upperBound))")
      if movie.hasSound {
        Button { synth.isVideoThroughEffects.toggle() } label: { icon("wand.and.sparkles").foregroundStyle(synth.isVideoThroughEffects ? Color.lilac : .white) }
          .accessibilityLabel("Effects on the video's own sound").accessibilityValue(synth.isVideoThroughEffects ? "On" : "Off").accessibilityIdentifier("movie-effects")
        Button { movie.isMuted.toggle() } label: { icon(movie.isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill") }
          .accessibilityLabel(movie.isMuted ? "Turn on the video's own sound" : "Mute the video's own sound").accessibilityIdentifier("movie-sound")
      }
    }
  }
  /// For the UI test: the points must play the frame that is on the screen.
  private var pace: some View {
    _ = movie.seconds // looked at again as it moves
    let p = movie.pace, points = synth.engine.points().prefix(2).map(\.y)
    return Text(verbatim: String(format: "looks %d new %d refused %d read %d slowest %.0f behind %.3f unasked %.3f drawn %d video %.2f missed %.2f y %.4f %.4f", p.looks, p.new, p.refused, p.read, p.slowest, p.behind, p.unasked, synth.drawings, movie.place, synth.missed, points.first ?? 0, points.last ?? 0))
      .font(.system(size: 6)).lineLimit(3).frame(width: 60).accessibilityIdentifier("movie-pace")
      .onTapGesture { movie.measureAgain() }
  }
  private func icon(_ name: String) -> some View { Image(systemName: name).frame(width: 44, height: 44).contentShape(Rectangle()) }
  private func words(_ seconds: Double) -> String { Duration.seconds(seconds).formatted(.time(pattern: .minuteSecond)) }
}

private struct CameraBar: View {
  let camera: Camera

  var body: some View {
    HStack {
      Text(camera.note ?? camera.name).font(.callout).lineLimit(2).padding(.leading, 8)
      if camera.hasOthers {
        Button { camera.change() } label: { Image(systemName: "arrow.triangle.2.circlepath.camera").font(.title3).frame(width: 44, height: 44).contentShape(Rectangle()) }
          .accessibilityLabel("Change camera").accessibilityIdentifier("change-camera")
      }
    }
    .frame(minHeight: 44)
  }
}
