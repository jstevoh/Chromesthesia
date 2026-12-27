import AVFoundation
import Synchronization

/// Where frames go: the engine, or a recording, from any thread, until it is closed. After `close` returns nothing
/// more comes, so a late frame can't cover the picture chosen next.
public final class FrameSink<What: Sendable>: Sendable {
  private let give = Mutex<(@Sendable (What) -> Void)?>(nil)
  public init() {}
  public func open(_ give: @escaping @Sendable (What) -> Void) { self.give.withLock { $0 = give } }
  public func close() { give.withLock { $0 = nil } }
  public func send(_ what: What) { give.withLock { $0?(what) } }
}

/// The same for every other screen that shows the picture, each known by a number of its own.
public final class FrameFan: Sendable {
  private let all = Mutex<[UUID: @Sendable (Frame) -> Void]>([:])
  public init() {}
  public func open(_ id: UUID, _ give: @escaping @Sendable (Frame) -> Void) { all.withLock { $0[id] = give } }
  public func close(_ id: UUID) { all.withLock { $0[id] = nil } }
  public func close() { all.withLock { $0 = [:] } }
  var count: Int { all.withLock { $0.count } }
  public func send(_ frame: Frame) { all.withLock { for give in $0.values { give(frame) } } }
}

/// Takes a video's frames as they are shown and reads them, on a queue of its own: when it was
/// done from the main thread, a screen that hung for a moment held up the sound as well.
final class FrameFeed: @unchecked Sendable { // everything below `queue` is used on it alone
  let sink = FrameSink<Pixels>()
  /// The whole frames, for a recording.
  let film = FrameSink<Frame>()
  let walls = FrameFan()
  private let queue = DispatchQueue(label: "org.omnibrains.chromesthesia.video", qos: .userInteractive)
  private var clock: (any DispatchSourceTimer)?
  private var output: AVPlayerItemVideoOutput?
  private var turn = CGImagePropertyOrientation.up
  private var shape = 1.0, isPlaying = false, isSeen = true
  private var frame: Frame?
  private var isNew = false, shownAt = 0.0, soundAt = 0.0, askedAt = 0.0
  private var played: (@Sendable () -> Double)?
  private var pace = Movie.Pace()
  /// When the last new frame came, by the device's clock.
  private let cameAt = Mutex(0.0)
  var lastNew: Double { cameAt.withLock { $0 } }

  func start() {
    queue.async { [self] in
      clock?.cancel()
      let clock = DispatchSource.makeTimerSource(flags: .strict, queue: queue)
      clock.schedule(deadline: .now(), repeating: .milliseconds(12), leeway: .milliseconds(2))
      clock.setEventHandler { [weak self] in self?.look() }
      clock.resume()
      self.clock = clock
    }
  }
  /// Every frame from now on, and first the one that shows: a video that stands still has no new one.
  func films(_ give: (@Sendable (Frame) -> Void)?) {
    guard let give else { return film.close() }
    film.open(give)
    queue.async { [self] in if let frame { film.send(frame) } }
  }
  func mirrors(_ id: UUID, _ give: (@Sendable (Frame) -> Void)?) {
    guard let give else { return walls.close(id) }
    walls.open(id, give)
    queue.async { [self] in if let frame { walls.send(frame) } }
  }
  func stop() {
    sink.close()
    film.close()
    walls.close()
    queue.async { [self] in
      clock?.cancel()
      clock = nil
      output = nil
      frame = nil
    }
  }
  /// The file now playing.
  func take(from output: AVPlayerItemVideoOutput, turn: CGImagePropertyOrientation) {
    let output = Handed(output)
    queue.async { [self] in
      self.output = output.it
      self.turn = turn
      frame = nil
    }
  }
  func fill(_ shape: Double) { queue.async { [self] in self.shape = shape; isNew = true } }
  func follow(playing: Bool, seen: Bool) { queue.async { [self] in isPlaying = playing; isSeen = seen } }
  func measured() -> Movie.Pace { queue.sync { pace } }
  func counts(_ played: @escaping @Sendable () -> Double) { queue.async { [self] in self.played = played } }
  func measureAgain() { queue.async { [self] in pace = Movie.Pace() } }

  private struct Handed<T>: @unchecked Sendable { let it: T; init(_ it: T) { self.it = it } }

  private func look() {
    guard let output, isSeen else { return }
    let moment = CACurrentMediaTime(), now = output.itemTime(forHostTime: moment)
    guard now.isNumeric else { return }
    if pace.looks > 0 { pace.unasked = max(pace.unasked, moment - askedAt) }
    askedAt = moment
    pace.looks += 1
    if isPlaying && now.seconds >= shownAt {
      let sound = played.map { $0() - soundAt } ?? .infinity
      pace.behind = max(pace.behind, min(now.seconds - shownAt, sound))
    }
    if output.hasNewPixelBuffer(forItemTime: now), let buffer = output.copyPixelBuffer(forItemTime: now, itemTimeForDisplay: nil) {
      frame = Frame(buffer, turn: turn)
      isNew = true
      pace.new += 1
      cameAt.withLock { $0 = moment }
      if let frame { film.send(frame); walls.send(frame) }
    }
    guard isNew, let frame else { return }
    isNew = false
    let from = ContinuousClock.now
    guard let pixels = Pixels(frame, filling: shape) else { pace.refused += 1; return }
    sink.send(pixels)
    shownAt = now.seconds
    soundAt = played?() ?? 0
    pace.read += 1
    pace.slowest = max(pace.slowest, (ContinuousClock.now - from) / .milliseconds(1))
  }
}
