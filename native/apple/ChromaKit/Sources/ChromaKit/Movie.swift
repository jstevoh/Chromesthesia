import AVFoundation
import Observation

/// A picture that changes by itself: a video or the camera. It hands the engine each new frame
/// as it is shown, so that a point plays the colour under it.
@MainActor public protocol LivePicture: AnyObject, Sendable {
  /// The shape of the view it fills, width over height.
  var shape: Double { get set }
  func start(filling shape: Double, _ onFrame: @escaping @MainActor (Pixels) -> Void)
  /// `seen` is false while the app is in the background, where an iPhone lets nothing be drawn.
  func follow(playing: Bool, seen: Bool)
  func end()
}

/// Why a video or a camera can't be the picture, for the person to read.
public struct LiveTrouble: LocalizedError {
  public let errorDescription: String?
  public init(_ why: String) { errorDescription = why }
}

/// A video as the picture. It moves while the app plays, and goes round and round in its loop.
@MainActor @Observable
public final class Movie: LivePicture {
  /// One file: a scene may have a wide and a tall one.
  private struct Clip: Sendable {
    let asset: AVURLAsset, turn: CGImagePropertyOrientation, shape: Double, seconds: Double

    init(_ url: URL) async throws {
      asset = AVURLAsset(url: url)
      let problem = LiveTrouble("That video could not be opened.")
      guard let (length, plays) = try? await asset.load(.duration, .isPlayable), plays,
        let track = try? await asset.loadTracks(withMediaType: .video).first,
        let (size, transform) = try? await track.load(.naturalSize, .preferredTransform),
        size.width > 0, size.height > 0, length.seconds.isFinite, length.seconds > 0
      else { throw problem }
      turn = CGImagePropertyOrientation(transform)
      shape = turn.isOnItsSide ? size.height / size.width : size.width / size.height
      seconds = length.seconds
    }
    /// How much of it shows in a view of this shape.
    func shows(in view: Double) -> Double { min(shape / view, view / shape) }
  }

  @ObservationIgnored public let player = AVPlayer()
  /// Where it is, in seconds from its start.
  public private(set) var seconds = 0.0
  public let length: Double
  /// The part that goes round.
  public private(set) var loop: ClosedRange<Double>
  public var isMuted = false { didSet { player.isMuted = isMuted } }

  @ObservationIgnored public var shape = 1.0 { didSet { if shape != oldValue { chooseClip(); isNew = true } } }
  @ObservationIgnored private let clips: [Clip]
  @ObservationIgnored private var showing: Int?
  /// What the files need while they play, such as leave to read them. Let go with the movie.
  @ObservationIgnored private let keeping: AnyObject?
  @ObservationIgnored private var output: AVPlayerItemVideoOutput?
  @ObservationIgnored private var watching: Task<Void, Never>?
  @ObservationIgnored private var frame: Frame?
  @ObservationIgnored private var isNew = false
  @ObservationIgnored private var isSeen = true
  @ObservationIgnored private var isSeeking = false
  @ObservationIgnored private var wanted: Double?

  /// Throws a `LiveTrouble` when a file is no video, or of a kind this device can't play.
  public init(_ files: [URL], keeping: AnyObject? = nil) async throws {
    var clips: [Clip] = []
    for file in files { clips.append(try await Clip(file)) }
    guard let length = clips.map(\.seconds).min() else { throw LiveTrouble("That video could not be opened.") }
    self.clips = clips
    self.length = length
    self.keeping = keeping
    loop = 0...length
    player.actionAtItemEnd = .none
    player.allowsExternalPlayback = false // on a television the points would have no picture under them
  }

  public func start(filling shape: Double, _ onFrame: @escaping @MainActor (Pixels) -> Void) {
    self.shape = shape
    chooseClip()
    watching?.cancel()
    watching = Task { [weak self] in
      while !Task.isCancelled {
        guard let self else { return }
        if let pixels = await look(), !Task.isCancelled { onFrame(pixels) }
        try? await Task.sleep(for: .milliseconds(16))
      }
    }
  }

  public func follow(playing: Bool, seen: Bool) {
    isSeen = seen
    if playing && seen { player.play() } else { player.pause() }
  }

  public func end() {
    watching?.cancel()
    player.pause()
    player.replaceCurrentItem(with: nil)
  }

  // MARK: Its place

  public func go(to place: Double) {
    let to = min(length, max(0, place))
    wanted = to
    seconds = to
    seek()
  }
  /// One seek at a time: a finger on the slider asks for more than a file can give.
  private func seek() {
    guard !isSeeking, let to = wanted else { return }
    wanted = nil
    isSeeking = true
    Task {
      _ = await player.seek(to: CMTime(seconds: to, preferredTimescale: 6000), toleranceBefore: .zero, toleranceAfter: .zero)
      isSeeking = false
      seek()
    }
  }

  /// A loop is at least this long.
  public static let shortest = 0.25
  public func loopStartsHere() { loop = min(seconds, max(0, length - Self.shortest))...max(loop.upperBound, min(length, seconds + Self.shortest)) }
  public func loopEndsHere() { loop = min(loop.lowerBound, max(0, seconds - Self.shortest))...max(seconds, min(length, Self.shortest)) }
  public func loopsAll() { loop = 0...length }

  // MARK: Its frames

  /// For the checks: how the engine's frames keep up with the screen's.
  public struct Pace: Sendable {
    public var looks = 0, new = 0, refused = 0, read = 0
    /// The slowest reading, in ms, and the furthest the engine was behind while playing, in s.
    public var slowest = 0.0, behind = 0.0
  }
  @ObservationIgnored public private(set) var pace = Pace()
  @ObservationIgnored private var handedOver = 0.0
  public func measureAgain() { pace = Pace() }

  private func chooseClip() {
    guard let best = clips.indices.max(by: { clips[$0].shows(in: shape) < clips[$1].shows(in: shape) }), best != showing else { return }
    let item = AVPlayerItem(asset: clips[best].asset)
    // Plain colours: a point plays 8 bits of red, green and blue, also of an HDR video.
    let output = AVPlayerItemVideoOutput(outputSettings: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
    ])
    item.add(output)
    self.output = output
    let isFirst = showing == nil
    showing = best
    player.replaceCurrentItem(with: item)
    if !isFirst { go(to: seconds) } // the phone was turned: the other drawing of the same moment
  }

  /// The picture as the engine reads it, when it has changed.
  private func look() async -> Pixels? {
    guard let output, let showing, isSeen else { return nil }
    let now = player.currentTime()
    pace.looks += 1
    if player.rate > 0 && !isSeeking && now.seconds >= handedOver { pace.behind = max(pace.behind, now.seconds - handedOver) }
    if !isSeeking && wanted == nil && now.isNumeric {
      // Ten times a second is enough for the slider, and each time its bar is drawn again.
      if abs(seconds - now.seconds) >= 0.1 || (player.rate == 0 && seconds != now.seconds) { seconds = now.seconds }
      if player.rate > 0 && (now.seconds >= loop.upperBound - 0.02 || now.seconds < loop.lowerBound - 0.1) { go(to: loop.lowerBound) }
    }
    if output.hasNewPixelBuffer(forItemTime: now), let buffer = output.copyPixelBuffer(forItemTime: now, itemTimeForDisplay: nil) {
      frame = Frame(buffer, turn: clips[showing].turn)
      isNew = true
      pace.new += 1
    }
    guard isNew, let frame else { return nil }
    isNew = false
    let from = ContinuousClock.now, pixels = await Self.read(frame, shape)
    pace.slowest = max(pace.slowest, (ContinuousClock.now - from) / .milliseconds(1))
    if pixels == nil { pace.refused += 1 } else { pace.read += 1; handedOver = now.seconds }
    return pixels
  }
  /// Off the main thread.
  private nonisolated static func read(_ frame: Frame, _ shape: Double) async -> Pixels? { Pixels(frame, filling: shape) }
}
