import AVFoundation
import Observation
import os

/// A picture that changes by itself: a video or the camera. It hands the engine each new frame
/// as it is shown, so that a point plays the colour under it.
@MainActor public protocol LivePicture: AnyObject, Sendable {
  /// The shape of the view it fills, width over height.
  var shape: Double { get set }
  /// `onFrame` is called from a thread of the picture's own.
  func start(filling shape: Double, _ onFrame: @escaping @Sendable (Pixels) -> Void)
  /// `seen` is false while the app is in the background, where an iPhone lets nothing be drawn.
  func follow(playing: Bool, seen: Bool)
  /// Hands each whole frame to a recording too, from a thread of its own, until it is called with nil.
  func film(_ give: (@Sendable (Frame) -> Void)?)
  /// The same to another screen that shows the picture, for as many screens as there are.
  func mirror(_ screen: UUID, _ give: (@Sendable (Frame) -> Void)?)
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
  struct Clip: Sendable {
    private(set) var asset: AVURLAsset
    let turn: CGImagePropertyOrientation, shape: Double, seconds: Double
    /// The tracks with its sound, if it has any.
    let sounds: [CMPersistentTrackID]

    init(_ url: URL) async throws {
      asset = AVURLAsset(url: url)
      // The system's media service answers each of these, and one that is busy or just starting takes its time.
      let log = Logger(subsystem: "org.omnibrains.chromesthesia", category: "movie")
      log.notice("opens a video")
      let problem = LiveTrouble("That video could not be opened.")
      guard let (length, plays) = try? await asset.load(.duration, .isPlayable), plays, length.seconds.isFinite, length.seconds > 0 else { throw problem }
      log.notice("knows a video's length")
      guard let track = try? await asset.loadTracks(withMediaType: .video).first,
        let (size, transform) = try? await track.load(.naturalSize, .preferredTransform),
        size.width > 0, size.height > 0
      else { throw problem }
      log.notice("opened a video")
      turn = CGImagePropertyOrientation(transform)
      shape = turn.isOnItsSide ? size.height / size.width : size.width / size.height
      seconds = length.seconds
      var sounds: [CMPersistentTrackID] = []
      for track in (try? await asset.loadTracks(withMediaType: .audio)) ?? [] where (try? await track.load(.isEnabled)) ?? true { sounds.append(track.trackID) }
      self.sounds = sounds
    }
    /// The same file, from the system's service as it is now. What was read of it still holds.
    func again() -> Clip {
      var clip = self
      clip.asset = AVURLAsset(url: asset.url)
      return clip
    }
    /// How much of it shows in a view of this shape.
    func shows(in view: Double) -> Double { min(shape / view, view / shape) }
  }

  /// Another one after `makeAgain`.
  public private(set) var player = Movie.newPlayer()
  /// Where it is, in seconds from its start.
  public private(set) var seconds = 0.0
  public let length: Double
  /// The part that goes round.
  public private(set) var loop: ClosedRange<Double>
  /// Whether it has a sound of its own.
  public var hasSound: Bool { clips.contains { !$0.sounds.isEmpty } }
  public var isMuted = false { didSet { setLevel() } }
  /// Its sound goes through the scanner's effects first.
  public var isThroughEffects = false { didSet { setLevel() } }
  /// For when the sound can't go through the engine, which has a volume of its own.
  @ObservationIgnored public var volume = 1.0 { didSet { setLevel() } }

  @ObservationIgnored public var shape = 1.0 { didSet { if shape != oldValue { chooseClip(); feed.fill(shape) } } }
  @ObservationIgnored private var clips: [Clip]
  @ObservationIgnored private var showing: Int?
  /// What the files need while they play, such as leave to read them. Let go with the movie.
  @ObservationIgnored private let keeping: AnyObject?
  @ObservationIgnored private let feed = FrameFeed()
  /// Where its sound goes: into an engine, or straight to the speakers when there is none.
  @ObservationIgnored private var engine: Engine?
  @ObservationIgnored private var sound: VideoSound?
  @ObservationIgnored private var watching: Task<Void, Never>?
  @ObservationIgnored private var isSeeking = false
  @ObservationIgnored private var wanted: Double?
  /// Where it was on the way through the loop, by the device's clock. Nil when it stops or is moved.
  @ObservationIgnored private var onTheWay: (place: Double, at: Double)?

  /// One time round the loop: the video stands for as long as the system needs to jump.
  struct Round {
    /// Where it should be at a moment of the device's clock.
    var place: Double, at: Double
    /// Seconds that were allowed for the jump, and how many more it needed.
    var allowed: Double, lost = 0.0
    var isSecondTry = false
  }
  /// The jump that was just made, until it is looked at.
  @ObservationIgnored private var round: Round?
  @ObservationIgnored private var landedAt = 0.0
  /// What a jump takes on this device: at first what it mostly was at GitHub, then learned.
  @ObservationIgnored private var jumpTakes = 0.03
  /// The last jumps, for the checks.
  @ObservationIgnored private(set) var rounds: [Round] = []

  /// Throws a `LiveTrouble` when a file is no video, or of a kind this device can't play.
  public init(_ files: [URL], keeping: AnyObject? = nil) async throws {
    var clips: [Clip] = []
    let opening = files.map { file in Task { try await Clip(file) } } // side by side: each waits for the system
    for clip in opening { clips.append(try await clip.value) }
    guard let length = clips.map(\.seconds).min() else { throw LiveTrouble("That video could not be opened.") }
    self.clips = clips
    self.length = length
    self.keeping = keeping
    loop = 0...length
  }
  private static func newPlayer() -> AVPlayer {
    let player = AVPlayer()
    player.actionAtItemEnd = .none
    player.allowsExternalPlayback = false // on a television the points would have no picture under them
    return player
  }

  /// The system restarted its media service, and players made before it are dead. This one goes on at the
  /// same place, standing still until `follow` says that it plays.
  public func makeAgain() {
    let place = wanted ?? seconds
    player.pause()
    clips = clips.map { $0.again() }
    player = Self.newPlayer()
    isSeeking = false // the old player may never answer
    round = nil
    showing = nil
    chooseClip()
    go(to: place)
  }

  /// Call it before `start`.
  public func sounds(through engine: Engine) {
    self.engine = engine
  }
  private func setLevel() {
    player.volume = sound == nil ? Float(volume) : 1
    player.isMuted = sound == nil && isMuted
    if sound != nil { engine?.setInput(level: isMuted ? 0 : 1, throughEffects: isThroughEffects) }
  }

  public func start(filling shape: Double, _ onFrame: @escaping @Sendable (Pixels) -> Void) {
    self.shape = shape
    feed.fill(shape)
    chooseClip()
    feed.sink.open(onFrame)
    feed.start()
    watching?.cancel()
    watching = Task { [weak self] in
      while !Task.isCancelled {
        guard let self else { return }
        follow()
        try? await Task.sleep(for: .milliseconds(16))
      }
    }
  }

  public func follow(playing: Bool, seen: Bool) {
    feed.follow(playing: playing, seen: seen)
    if playing && seen { player.play() } else { player.pause() }
  }

  public func film(_ give: (@Sendable (Frame) -> Void)?) { feed.films(give) }
  public func mirror(_ screen: UUID, _ give: (@Sendable (Frame) -> Void)?) { feed.mirrors(screen, give) }
  /// For the checks: how many screens take its frames.
  public var mirrors: Int { feed.walls.count }

  public func end() {
    watching?.cancel()
    feed.stop()
    sound?.end()
    player.pause()
    player.replaceCurrentItem(with: nil)
  }

  // MARK: Its place

  public func go(to place: Double) {
    round = nil
    jump(to: place)
  }
  private func jump(to place: Double) {
    let to = min(length, max(0, place))
    onTheWay = nil
    wanted = to
    seconds = to
    seek()
  }
  /// One seek at a time: a finger on the slider asks for more than a file can give.
  private func seek() {
    guard !isSeeking, let to = wanted else { return }
    wanted = nil
    isSeeking = true
    Task { [player] in
      _ = await player.seek(to: CMTime(seconds: to, preferredTimescale: 6000), toleranceBefore: .zero, toleranceAfter: .zero)
      guard player === self.player else { return }
      isSeeking = false
      landedAt = CACurrentMediaTime()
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
    /// The slowest reading, in ms, and the most sound that played on an old frame, in s.
    public var slowest = 0.0, behind = 0.0
  }
  public var pace: Pace { feed.measured() }
  /// For the checks: how the system hands over its sound. `ahead` is of the last sample of each piece.
  public struct Pieces: Sendable {
    public var count = 0, jumps = 0, longest = 0
    public var leastAhead = Double.infinity, mostAhead = -Double.infinity
    mutating func add(_ frames: Int, ahead: Double, jumps: Bool) {
      count += 1
      longest = max(longest, frames)
      if jumps { self.jumps += 1 } else if ahead.isFinite { leastAhead = min(leastAhead, ahead); mostAhead = max(mostAhead, ahead) }
    }
  }
  public var pieces: Pieces { sound?.measured ?? Pieces() }
  public func measureAgain() { feed.measureAgain() }
  /// Seconds of sound the speakers have taken. A device that stops for a moment stops the sound too, and
  /// then nothing plays an old frame.
  public func counts(played: @escaping @Sendable () -> Double) { feed.counts(played) }

  /// A point plays 8 bits of red, green and blue, also of an HDR video.
  nonisolated static var plainColours: [String: Any] {
    [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferIOSurfacePropertiesKey as String: [String: Int](), // another screen can show it without a copy
      AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
    ]
  }
  /// The file that shows most in a view of this shape.
  private func best(for shape: Double) -> Int? { clips.indices.max { clips[$0].shows(in: shape) < clips[$1].shows(in: shape) } }

  /// The same video for a film or a sound that is made without playing it, in the size and the look of `art`, with its
  /// loop and its sound as they are now. That sound goes into `engine`, which plays nothing else.
  public func scene(like art: FilmArt, for engine: Engine) -> MovieScene? {
    guard let best = best(for: Double(art.width) / Double(art.height)) else { return nil }
    engine.setInput(level: isMuted ? 0 : 1, throughEffects: isThroughEffects)
    return MovieScene(clips[best], loop, like: art, for: engine, isHeard: !isMuted, keeping: MovieScene.Kept(what: keeping))
  }

  private func chooseClip() {
    guard let best = best(for: shape), best != showing else { return }
    let item = AVPlayerItem(asset: clips[best].asset)
    let output = AVPlayerItemVideoOutput(outputSettings: Self.plainColours)
    item.add(output)
    sound?.end()
    sound = engine.map { VideoSound(engine: $0, output: output) }
    item.audioMix = sound?.mix(for: clips[best].sounds)
    if item.audioMix == nil { sound = nil }
    setLevel()
    feed.take(from: output, turn: clips[best].turn)
    let isFirst = showing == nil
    showing = best
    player.replaceCurrentItem(with: item)
    if !isFirst { go(to: seconds) } // the phone was turned: the other drawing of the same moment
  }

  /// Keeps the slider and the loop.
  private func follow() {
    let now = player.currentTime(), clock = CACurrentMediaTime()
    // A player that the system has let go of says it stands at 0.
    guard !isSeeking, wanted == nil, now.isNumeric, player.currentItem?.status == .readyToPlay else { return }
    // Ten times a second is enough for the slider, and each time its bar is drawn again.
    if abs(seconds - now.seconds) >= 0.1 || (player.rate == 0 && seconds != now.seconds) { seconds = now.seconds }
    guard player.rate > 0 else { onTheWay = nil; round = nil; return }
    if let round, clock - landedAt >= 0.1 { look(at: round, now.seconds, clock) }
    guard !isSeeking else { return }
    if now.seconds >= loop.upperBound - 0.02 {
      // A screen that hung just now tells of the end late. It goes on where it would have been by now, or it
      // would fall behind the sound each time.
      goRound(past: onTheWay.map { $0.place + clock - $0.at - loop.upperBound } ?? 0, clock)
    } else if now.seconds < loop.lowerBound - 0.1 {
      go(to: loop.lowerBound)
    } else {
      onTheWay = (now.seconds, clock)
    }
  }

  /// To where it is `past` the loop's end, and further by what the jump itself takes.
  private func goRound(past: Double, _ clock: Double, isSecondTry: Bool = false) {
    let to = loop.lowerBound + max(0, past + jumpTakes).truncatingRemainder(dividingBy: loop.upperBound - loop.lowerBound)
    round = Round(place: to - jumpTakes, at: clock, allowed: jumpTakes, isSecondTry: isSecondTry)
    jump(to: to)
  }
  /// How late the video is after a jump. One that took far longer than others is made up for, once.
  private func look(at made: Round, _ now: Double, _ clock: Double) {
    round = nil
    let due = made.place + clock - made.at
    guard due < loop.upperBound - 0.1 else { return } // a loop so short that its end is here again
    let lost = due - now
    rounds = rounds.suffix(9) + [Round(place: made.place, at: made.at, allowed: made.allowed, lost: lost, isSecondTry: made.isSecondTry)]
    jumpTakes = min(0.15, max(0, jumpTakes + 0.3 * lost))
    if lost > 0.06, !made.isSecondTry { goRound(past: due - loop.lowerBound, clock, isSecondTry: true) }
  }
}
