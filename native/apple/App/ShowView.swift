import AVFoundation
import ChromaKit
import SwiftUI

/// The picture and its points and nothing else, as large as the screen or window it is on.
struct ShowView: View {
  static let window = "show"

  @Environment(Synth.self) private var synth
  let name: String
  /// Given by whoever takes the view away without SwiftUI's knowing.
  var given: UUID?
  @State private var own = UUID()
  private var id: UUID { given ?? own }

  var body: some View {
    let show = synth.showing
    GeometryReader { space in
      let size = ShowPlace.fit(shape: show.shape ?? space.size.width / max(1, space.size.height), in: space.size).size
      ZStack {
        Color.black
        ZStack {
          if let live = synth.picture.live {
            WallVideo(live: live).id(synth.picture.id).modifier(Filtered(filter: synth.look.filter, scale: ShowPlace.scale(of: size)))
          } else if let image = synth.picture.image(for: size.width / max(1, size.height)) {
            Image(decorative: image, scale: 1).resizable().scaledToFill()
              .modifier(Filtered(filter: synth.look.filter, scale: ShowPlace.scale(of: size)))
              .frame(width: size.width, height: size.height).clipped()
          }
          PointsView(isOnWall: true)
        }
        .frame(width: size.width, height: size.height).clipped()
        Color.black.opacity(show.isBlack ? 1 : 0).animation(.easeInOut(duration: 0.4), value: show.isBlack)
      }
      .onChange(of: space.size, initial: true) { show.shown(on: Show.Wall(id: id, name: name, size: space.size)) }
    }
    .background(.black).ignoresSafeArea()
    #if os(macOS)
    .pointerVisibility(.hidden)
    #endif
    .onDisappear { show.gone(id) }
    .accessibilityElement().accessibilityLabel("The picture for the audience")
  }
}

/// A video or the camera there. Not a second layer of the player's or the camera's own: Apple promises
/// a picture in one of those only. The frames that the engine reads are shown.
private struct WallVideo: View {
  let live: any LivePicture
  @State private var wall = Wall()
  /// Its own, not the screen's: a new filter makes a new view, and the old one may leave after that has come.
  @State private var id = UUID()

  var body: some View {
    LayerView { wall.layer }
      .onAppear { live.mirror(id) { [wall] in wall.show($0) } }
      .onDisappear { live.mirror(id, nil) }
  }

  /// `show` is called from the picture's own thread, one frame at a time.
  private final class Wall: @unchecked Sendable {
    let layer = TurnedLayer()
    private let screen: AVSampleBufferVideoRenderer
    private var kind: CMVideoFormatDescription?
    private var turn = CGImagePropertyOrientation.up

    @MainActor init() {
      layer.screen.videoGravity = .resizeAspectFill
      screen = layer.screen.sampleBufferRenderer
    }

    func show(_ frame: Frame) {
      if frame.turn != turn {
        turn = frame.turn
        DispatchQueue.main.async { [self, turn] in layer.turn = turn }
      }
      if screen.status == .failed || screen.requiresFlushToResumeDecoding { screen.flush() } // after a time in the background
      if kind.map({ !CMVideoFormatDescriptionMatchesImageBuffer($0, imageBuffer: frame.buffer) }) ?? true { kind = try? CMVideoFormatDescription(imageBuffer: frame.buffer) }
      let now = CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()), decodeTimeStamp: .invalid)
      guard let kind, let sample = try? CMSampleBuffer(imageBuffer: frame.buffer, formatDescription: kind, sampleTiming: now) else { return }
      sample.sampleAttachments[0][.displayImmediately] = true
      screen.enqueue(sample)
    }
  }
}

/// Frames that fill it, set upright: an upright phone's video is stored lying on its side.
private final class TurnedLayer: CALayer {
  let screen = AVSampleBufferDisplayLayer()
  var turn = CGImagePropertyOrientation.up { didSet { setNeedsLayout() } }

  override init() {
    super.init()
    masksToBounds = true
    addSublayer(screen)
  }
  override init(layer: Any) { super.init(layer: layer) }
  required init?(coder: NSCoder) { nil }

  override func layoutSublayers() {
    super.layoutSublayers()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    screen.setAffineTransform(.identity)
    screen.bounds = CGRect(origin: .zero, size: turn.isOnItsSide ? CGSize(width: bounds.height, height: bounds.width) : bounds.size)
    screen.position = CGPoint(x: bounds.midX, y: bounds.midY)
    #if os(iOS)
    screen.setAffineTransform(turn.upright(fromTheTop: true))
    #else
    screen.setAffineTransform(turn.upright(fromTheTop: false))
    #endif
    CATransaction.commit()
  }
}
