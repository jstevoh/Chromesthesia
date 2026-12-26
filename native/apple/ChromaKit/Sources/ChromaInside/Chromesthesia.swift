import ChromaKit
import Foundation
import Synchronization

/// Chromesthesia inside another program, which gives it a picture that moves and takes its sound: ChromaGlass plays its
/// liquid with it (plan/2.77.md). It draws nothing. Every call may come from any thread, except `render`, the audio thread's.
///
///     let synth = Chromesthesia(saved: data)
///     synth.plate.push(surface, isP3: false, at: now) { letGo() }   // for each frame that `plate.wants`
///     let speakers = Speakers(synth)                                // or `render`, in an audio graph of the program's own
///     synth.play(); speakers.start { trouble in }
public final class Chromesthesia: @unchecked Sendable { // `now` is behind its lock, the rest is made once
  /// Where the picture comes in.
  public let plate: PlateDoor
  /// The beat of the music that the picture moves to.
  public let beat = Beat()
  public let sampleRate: Double
  let engine: Engine

  struct Now {
    var patch: Patch, drone: Drone?, formulas: [String], isPlaying = false
  }
  let now: Mutex<Now>

  /// `saved` is what `saved` gave last time. Without it, or when it makes no sense, it opens on the first patch.
  public init(sampleRate: Double = 48000, saved: Data? = nil) {
    self.sampleRate = sampleRate
    let engine = Engine(sampleRate: sampleRate), last = saved.flatMap(LastSound.init(data:))
    self.engine = engine
    plate = PlateDoor { engine.setFrame($0, at: $1) } // with its time, so that a patch can play what moves
    let patch = last?.patch ?? Patch.shipped.first ?? Patch(name: "Chromesthesia", fields: [:]), sound = last?.sound ?? patch
    now = Mutex(Now(patch: patch, drone: sound.drone, formulas: Self.formulas(of: sound)))
    if let last { engine.device = last.device }
    engine.load(sound)
    engine.setHost(.always, keysPick: false, followsTempo: true)
  }

  // MARK: Playing

  public var isPlaying: Bool { now.withLock { $0.isPlaying } }
  public func play() { set(playing: true) }
  /// The last notes ring out, for some seconds with a long release or a large room.
  public func stop() { set(playing: false) }
  private func set(playing: Bool) {
    now.withLock {
      $0.isPlaying = playing
      plate.isOpen = playing
      engine.setPlaying(playing)
    }
  }

  /// The audio thread's: fills both sides. `time` is when the first sample is heard, in seconds of the host's clock (as
  /// CACurrentMediaTime has them); without it the steps don't keep to the beat.
  public func render(left: UnsafeMutablePointer<Float>, right: UnsafeMutablePointer<Float>, frames: Int, at time: Double? = nil) {
    if let time, let (tempo, beat) = beat.at(time) { engine.song(tempo: tempo, beat: beat, isMoving: true) } else { engine.song(tempo: 0, beat: .nan, isMoving: false) }
    engine.render(left: left, right: right, frames: frames)
  }
  /// Seconds by which all that sounds comes late, inside the engine.
  public var delay: Double { engine.busDelay }

  /// Where the points are, to be drawn over the picture.
  public var points: [ScanPoint] { engine.points() }

  // MARK: The sound

  /// Every setting as it is now, for the program to keep: with a show, or for its next start.
  public var saved: Data? {
    let (patch, sound) = now.withLock { now in (now.patch, self.sound(now)) }
    return try? LastSound(patch: patch, sound: sound, device: engine.device).data()
  }
  /// Goes back to what `saved` gave. false, and nothing changed, when it makes no sense.
  @discardableResult public func restore(_ data: Data) -> Bool {
    guard let last = LastSound(data: data) else { return false }
    now.withLock {
      engine.device = last.device
      start(last.sound, from: last.patch, &$0)
    }
    return true
  }

  func load(_ next: Patch) {
    now.withLock { now in
      let next = next.keepingDrone(of: sound(now))
      start(next, from: next, &now)
    }
  }
  func play(_ drone: Drone) {
    now.withLock {
      engine.play(drone, after: $0.drone)
      $0.drone = drone
    }
  }
  func setFormula(_ text: String, for axis: Engine.Axis) throws(Engine.FormulaError) {
    try engine.setFormula(text, for: axis)
    now.withLock { $0.formulas[Int(axis.rawValue)] = text }
  }

  private func start(_ sound: Patch, from patch: Patch, _ now: inout Now) {
    engine.load(sound)
    now.patch = patch
    now.drone = sound.drone
    now.formulas = Self.formulas(of: sound)
  }
  private static func formulas(of patch: Patch) -> [String] { [patch.formula(.x), patch.formula(.y)] }
  private func sound(_ now: Now) -> Patch {
    var sound = engine.sound(of: now.patch)
    if let drone = now.drone { sound = sound.named(after: drone) }
    return Patch(id: sound.id, name: sound.name, about: sound.about, trim: sound.trim, fields: sound.fields.merging(["formulaX": now.formulas[0], "formulaY": now.formulas[1]]) { $1 })
  }
}

/// The beat, told from any thread and read by the audio thread, which waits for nobody.
public final class Beat: @unchecked Sendable {
  private let edition = Atomic<UInt64>(0), tempo = Atomic<UInt64>(0), zero = Atomic<UInt64>(0)
  private let turn = Mutex(())

  /// `tempo` in beats a minute, and which beat it was, or will be, at `time` in seconds of the host's clock. Told again whenever the
  /// program knows better: a small correction moves the next step, not the one that sounds.
  public func set(tempo: Double, beat: Double, at time: Double) {
    guard tempo > 0, tempo.isFinite, beat.isFinite, time.isFinite else { return clear() }
    put(tempo, time - beat * 60 / tempo)
  }
  /// The music has stopped, or nobody knows its beat: the steps go on by the patch's own tempo.
  public func clear() { put(0, 0) }

  private func put(_ tempo: Double, _ zero: Double) {
    turn.withLock { _ in
      edition.wrappingAdd(1, ordering: .sequentiallyConsistent) // odd while it is half told
      self.tempo.store(tempo.bitPattern, ordering: .sequentiallyConsistent)
      self.zero.store(zero.bitPattern, ordering: .sequentiallyConsistent)
      edition.wrappingAdd(1, ordering: .sequentiallyConsistent)
    }
  }
  /// The audio thread's alone. nil while there is none. While it is half told, the one before still holds.
  func at(_ time: Double) -> (tempo: Double, beat: Double)? {
    let before = edition.load(ordering: .sequentiallyConsistent)
    let told = (tempo: Double(bitPattern: tempo.load(ordering: .sequentiallyConsistent)), zero: Double(bitPattern: zero.load(ordering: .sequentiallyConsistent)))
    if before & 1 == 0, edition.load(ordering: .sequentiallyConsistent) == before { last = told }
    return last.tempo > 0 ? (last.tempo, (time - last.zero) * last.tempo / 60) : nil
  }
  private var last = (tempo: 0.0, zero: 0.0) // `at`'s own
}
