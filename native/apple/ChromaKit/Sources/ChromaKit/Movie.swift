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
    let turn: CGImagePropertyOrientation, transform: CGAffineTransform, shape: Double, seconds: Double
    /// The tracks with its sound, if it has any.
    let sounds: [CMPersistentTrackID]
    /// The picture's track and those, to lay out in a line, and which part of the file each fills. Only read.
    private struct Tracks: @unchecked Sendable { let all: [(track: AVAssetTrack, from: CMTime, to: CMTime)] }
    private var tracks: Tracks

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
      self.transform = transform
      shape = turn.isOnItsSide ? size.height / size.width : size.width / size.height
      seconds = length.seconds
      var sounds: [CMPersistentTrackID] = [], tracks: [(track: AVAssetTrack, from: CMTime, to: CMTime)] = []
      func keep(_ track: AVAssetTrack) async { if let part = try? await track.load(.timeRange) { tracks.append((track, part.start, part.end)) } }
      await keep(track)
      for track in (try? await asset.loadTracks(withMediaType: .audio)) ?? [] where (try? await track.load(.isEnabled)) ?? true {
        sounds.append(track.trackID)
        await keep(track)
      }
      self.sounds = sounds
      self.tracks = Tracks(all: tracks)
    }
    /// The file laid out in a line that goes round, and its sounds there. Nil when the system won't: then the file is played.
    func laid(_ line: LoopLine) -> (asset: AVComposition, sounds: [CMPersistentTrackID])? {
      guard line.rounds > 0, tracks.all.count == 1 + sounds.count else { return nil }
      func time(_ ticks: Int) -> CMTime { CMTime(value: CMTimeValue(ticks), timescale: CMTimeScale(LoopLine.ticks)) }
      let made = AVMutableComposition()
      var ids: [CMPersistentTrackID] = []
      for (nth, (track, begins, ends)) in tracks.all.enumerated() {
        guard let copy = made.addMutableTrack(withMediaType: nth == 0 ? .video : .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { return nil }
        if nth == 0 { copy.preferredTransform = transform } else { ids.append(copy.trackID) }
        var at = 0
        for piece in line.pieces {
          // A sound may begin later than the picture or end sooner: silence there, and the next piece at its own place.
          let from = max(time(piece.lowerBound), begins), to = min(time(piece.upperBound), ends)
          if from < to {
            do { try copy.insertTimeRange(CMTimeRange(start: from, end: to), of: track, at: time(at) + from - time(piece.lowerBound)) } catch { return nil }
          }
          at += piece.count
        }
      }
      return (made, ids)
    }
    /// The same file, from the system's service as it is now. What was read of it still holds, but its tracks are the old
    /// service's: it is played as it is from here on, and jumps at the end of a round.
    func again() -> Clip {
      var clip = self
      clip.asset = AVURLAsset(url: asset.url)
      clip.tracks = Tracks(all: [])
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
  /// How the player's item is laid out. The loop may have changed since.
  @ObservationIgnored private var line: LoopLine
  /// Where it is now, by the player.
  public var place: Double { line.place(at: player.currentTime().seconds) }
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
  /// When a picture that stood still was last helped on, and how long to leave it alone after that.
  @ObservationIgnored private var helpedAt = 0.0
  @ObservationIgnored private var restsFor = 1.0
  /// When the video last stood because it was meant to.
  @ObservationIgnored private var stoodAt = 0.0
  /// For the checks.
  @ObservationIgnored private(set) var helped = 0
  static var helps = true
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
    line = LoopLine(0...length, of: length, rounds: 0)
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
    let moment = CMTime(seconds: line.moment(of: to), preferredTimescale: CMTimeScale(LoopLine.ticks))
    Task { [player] in
      _ = await player.seek(to: moment, toleranceBefore: .zero, toleranceAfter: .zero)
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
    /// The longest time in which the system was not asked for a new frame, in s. An old frame that isn't explained by this
    /// is one the system had nothing newer for: a decoder that is late leaves out all up to the next whole picture.
    public var unasked = 0.0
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
    let isFirst = showing == nil
    show(best)
    if !isFirst { go(to: seconds) } // the phone was turned: the other drawing of the same moment
  }
  /// Plays a file, laid out for the loop as it is now.
  private func show(_ best: Int) {
    let wished = LoopLine(loop, of: clips[best].seconds), laid = clips[best].laid(wished)
    line = laid == nil ? LoopLine(loop, of: clips[best].seconds, rounds: 0) : wished
    let item = AVPlayerItem(asset: laid?.asset ?? clips[best].asset)
    let output = AVPlayerItemVideoOutput(outputSettings: Self.plainColours)
    item.add(output)
    sound?.end()
    sound = engine.map { VideoSound(engine: $0, output: output) }
    item.audioMix = sound?.mix(for: laid?.sounds ?? clips[best].sounds)
    if item.audioMix == nil { sound = nil }
    setLevel()
    feed.take(from: output, turn: clips[best].turn)
    showing = best
    player.replaceCurrentItem(with: item)
  }

  /// The loop was changed since the video was laid out.
  private var isOutOfLine: Bool { line.rounds > 0 && line.loop != loop }
  private func layAnew(at place: Double) {
    guard let showing else { return }
    show(showing)
    go(to: place)
  }

  /// Keeps the slider and the loop.
  private func follow() {
    let moment = player.currentTime(), now = line.place(at: moment.seconds), clock = CACurrentMediaTime()
    // A player that the system has let go of says it stands at 0.
    guard !isSeeking, wanted == nil, moment.isNumeric, player.currentItem?.status == .readyToPlay else { return }
    // Ten times a second is enough for the slider, and each time its bar is drawn again.
    if abs(seconds - now) >= 0.1 || (player.rate == 0 && seconds != now) { seconds = now }
    guard player.rate > 0 else {
      (onTheWay, round, stoodAt) = (nil, nil, clock)
      if isOutOfLine { layAnew(at: now) } // now, so that Play finds it ready
      return
    }
    if let round, clock - landedAt >= 0.1 { look(at: round, now, clock) }
    guard !isSeeking else { return }
    if isOutOfLine {
      // It plays on in the old line until that would go wrong.
      guard now < loop.lowerBound - 0.1 || now >= min(line.loop.upperBound, loop.upperBound) - 0.02 else { return }
      layAnew(at: now < loop.lowerBound || now >= loop.upperBound - 0.02 ? loop.lowerBound : now)
    } else if line.rounds > 0 ? moment.seconds >= line.over - 0.02 : now >= loop.upperBound - 0.02 {
      // A screen that hung just now tells of the end late. It goes on where it would have been by now, or it
      // would fall behind the sound each time.
      goRound(past: onTheWay.map { $0.place + clock - $0.at - loop.upperBound } ?? 0, clock)
    } else if now < loop.lowerBound - 0.1 {
      go(to: loop.lowerBound)
    } else {
      onTheWay = (now, clock)
      if Self.helps { helpOn(clock) }
    }
  }

  /// A decoder that was late once leaves out everything up to the file's next whole picture, which may be seconds away, and
  /// the picture stands still till then. Sent to where it is, it starts from the whole picture before and is there sooner.
  /// A video whose picture really stands still is asked less and less often.
  private func helpOn(_ clock: Double) {
    let last = feed.lastNew
    if last > helpedAt + 0.5 { restsFor = 1 }
    guard round == nil, last > 0, clock - max(last, landedAt, stoodAt) > 0.25, clock - helpedAt > restsFor else { return }
    (helpedAt, restsFor) = (clock, min(60, restsFor * 2))
    helped += 1
    jump(to: line.place(at: player.currentTime().seconds) + jumpTakes)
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
