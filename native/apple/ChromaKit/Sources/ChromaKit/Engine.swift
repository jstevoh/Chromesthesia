import ChromaCore
import Foundation
import Synchronization

/// One of the engine's numbers, by its name in a saved patch.
public struct Parameter: Identifiable, Hashable, Sendable {
  public let id: Int
  public let key: String
  /// 1, one for each voice, or one for each step of each voice.
  public let count: Int
  /// The steps in a round of the drone sequencer. Step `s` of voice `v` is number `v * steps + s`.
  public static let steps = Int(CHROMA_STEPS)
  public var hasSteps: Bool { count > Int(CHROMA_POINTS) }
  /// How long its list in a saved patch is: a list of steps is inside its voice.
  var lists: Int { hasSteps ? count / Self.steps : count }
  public let range: ClosedRange<Double>
  public let usual: Double
  /// The names of its choices, in the order of their numbers; empty for a plain number or switch.
  public let choices: [String]
  /// Whole numbers only: a switch or a choice.
  public let isStepped: Bool

  public static let all: [Parameter] = (0..<Int(chroma_param_count())).map { nth in
    let info = chroma_param_info(Int32(nth))
    var choices: [String] = []
    while let name = chroma_param_choice(info.id, Int32(choices.count)) { choices.append(String(cString: name)) }
    return Parameter(id: Int(info.id), key: String(cString: info.key), count: Int(info.count), range: info.min...info.max, usual: info.usual, choices: choices, isStepped: info.stepped)
  }
  private static let byKey = Dictionary(uniqueKeysWithValues: all.map { ($0.key, $0) })
  /// The parameter with this key. Asking for one that isn't there is a mistake in the code.
  public static func named(_ key: String) -> Parameter {
    guard let found = byKey[key] else { preconditionFailure("no parameter \(key)") }
    return found
  }
  static func find(_ key: String) -> Parameter? { byKey[key] }

  /// For the sliders of a slot of effects ("characterParams"): the parameter that chooses the effect.
  public var effect: Parameter? {
    guard key.hasSuffix("Params") else { return nil }
    return Self.find(String(key.dropLast("Params".count)) + "Effect")
  }
  /// The name in a saved patch of one of an effect's sliders, and where it is when a patch
  /// doesn't say. nil past the effect's last.
  public func slider(_ nth: Int, of effect: Int) -> (key: String, usual: Double)? {
    var usual = 0.0
    guard let key = chroma_effect_slider(Int32(id), Int32(effect), Int32(nth), &usual) else { return nil }
    return (String(cString: key), usual)
  }
}

public struct ScanPoint: Identifiable, Hashable, Sendable {
  public let id: Int
  /// Across and down the picture, 0 to 1.
  public let x, y: Double
  /// nil while its voice is quiet.
  public let hertz: Double?
  /// The picture's own colour there, whatever filter it is shown with.
  public let under: RGB?
  /// In landscape mode, the loop over the picture that is its wave: places like its own. Empty in the others.
  public let loop: [SIMD2<Double>]

  public init(id: Int, x: Double, y: Double, hertz: Double?, under: RGB? = nil, loop: [SIMD2<Double>] = []) {
    self.id = id
    self.x = x
    self.y = y
    self.hertz = hertz
    self.under = under
    self.loop = loop
  }
}

/// What the engine shows of itself on the picture.
public struct Scan: Sendable, ExpressibleByArrayLiteral {
  public let points: [ScanPoint]
  /// Where a score is read, 0 to 1 across the picture. nil when none is.
  public let playhead: Double?

  public init(_ points: [ScanPoint], playhead: Double? = nil) {
    self.points = points
    self.playhead = playhead
  }
  public init(arrayLiteral points: ScanPoint...) { self.init(points) }
}

/// One of a picture's main colors, and the instrument it plays in the sound mode Color.
public struct PictureColor: Hashable, Sendable {
  /// 0 to 1.
  public let red, green, blue: Double
  /// How much of the picture it is, 0 to 1.
  public let share: Double
  public let instrument: String
}

/// The sound engine. `render` belongs to the audio thread; everything else to the main one.
public final class Engine: @unchecked Sendable {
  public enum Axis: Int32, Sendable { case x = 0, y = 1 }
  public struct FormulaError: Error, Equatable { public let why: String }

  /// What the core was given and doesn't give back: for `restart`, and the picture also to tell the points' colours by.
  private struct Given {
    var formulas: [Axis: String] = [:], picture: Pixels?, isPlaying = false, host: (plays: Plays, keysPick: Bool, followsTempo: Bool)?
    /// The core before this one: a screen may have been reading it.
    var last: OpaquePointer?
  }
  private let current: Atomic<OpaquePointer>
  private let given = Mutex(Given())
  /// A plug-in's host and its window may both load a sound: one at a time.
  private let turn = NSRecursiveLock()
  private var core: OpaquePointer { current.load(ordering: .acquiring) }
  public private(set) var sampleRate: Double
  private let latencyBits = Atomic<UInt64>(0)
  /// Seconds from the time a buffer is for to when it is heard, in these speakers or headphones.
  public var latency: Double {
    get { Double(bitPattern: latencyBits.load(ordering: .relaxed)) }
    set { latencyBits.store(newValue.bitPattern, ordering: .relaxed) }
  }

  public init(sampleRate: Double) {
    self.sampleRate = sampleRate
    current = Atomic(chroma_create(sampleRate))
  }
  deinit {
    chroma_destroy(core)
    if let last = given.withLock({ $0.last }) { chroma_destroy(last) }
  }

  /// The same sound from the start and at this rate, with nothing of what played before still ringing. Not while it renders.
  public func restart(sampleRate rate: Double) {
    turn.lock()
    defer { turn.unlock() }
    given.withLock { given in
      guard let next = chroma_create(rate) else { return }
      let old = core
      chroma_begin(next)
      for p in Parameter.all { for nth in 0..<Int32(p.count) { chroma_set(next, Int32(p.id), nth, chroma_get(old, Int32(p.id), nth)) } }
      for (axis, text) in given.formulas { _ = chroma_set_formula(next, axis.rawValue, text, nil, 0) }
      chroma_end(next, true)
      if let host = given.host { chroma_host(next, ChromaPlays(rawValue: host.plays.rawValue), host.keysPick, host.followsTempo) }
      if let picture = given.picture { Self.give(picture, to: next) }
      chroma_set_playing(next, given.isPlaying)
      current.store(next, ordering: .releasing)
      sampleRate = rate
      if let last = given.last { chroma_destroy(last) }
      given.last = old
    }
  }

  public subscript(parameter: Parameter, voice: Int = 0) -> Double {
    get { chroma_get(core, Int32(parameter.id), Int32(voice)) }
    set { chroma_set(core, Int32(parameter.id), Int32(voice), newValue) }
  }

  /// Changes made inside are heard together. `fresh` forgets the pitches of the patch before.
  public func together(fresh: Bool = false, _ changes: () -> Void) {
    turn.lock()
    defer { turn.unlock() }
    let core = core
    chroma_begin(core)
    changes()
    chroma_end(core, fresh)
  }

  public func setFormula(_ text: String, for axis: Axis) throws(FormulaError) {
    var why = [CChar](repeating: 0, count: 256)
    if chroma_set_formula(core, axis.rawValue, text, &why, why.count) { given.withLock { $0.formulas[axis] = text } } else {
      throw FormulaError(why: String(decoding: why.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }, as: UTF8.self))
    }
  }

  /// This one may come from any thread, one at a time.
  public func setPicture(_ pixels: Pixels) {
    Self.give(pixels, to: core)
    given.withLock { $0.picture = pixels }
  }
  private static func give(_ pixels: Pixels, to core: OpaquePointer) {
    pixels.rgba.withUnsafeBufferPointer { chroma_set_picture(core, $0.baseAddress, Int32(pixels.width), Int32(pixels.height)) }
  }

  /// The next frame of a video or a camera, so that the engine can tell what moves in it (`playOnMotion`).
  /// `time` is in seconds, by a clock that runs on. From any thread, as `setPicture`.
  public func setFrame(_ pixels: Pixels, at time: Double = ProcessInfo.processInfo.systemUptime) {
    given.withLock { $0.picture = pixels }
    pixels.rgba.withUnsafeBufferPointer { chroma_set_frame(core, $0.baseAddress, Int32(pixels.width), Int32(pixels.height), time) }
  }

  public func setPlaying(_ playing: Bool) {
    chroma_set_playing(core, playing)
    given.withLock { $0.isPlaying = playing }
  }

  // MARK: One tempo with others, for the app: a plug-in has its host's

  /// Another's MIDI clock leads the steps, the synced scan and the synced drone sequencer. Until one is heard, the engine goes by itself.
  public func followClock(_ follows: Bool) { chroma_follow_clock(core, follows) }
  /// One of that clock's messages and the second it is for. From one thread at a time.
  func hearClock(_ status: UInt8, _ a: UInt8, _ b: UInt8, at second: Double) { chroma_hear_clock(core, status, a, b, second) }
  func forgetClock() { chroma_hear_clock(core, 0, 0, 0, 0) }
  /// The tempo of the clock that is heard, or nil before there is one.
  public var clockTempo: Double? {
    let tempo = chroma_clock_tempo(core)
    return tempo > 0 ? tempo : nil
  }
  /// The engine's own clock goes out with its MIDI messages. Each call begins it again, for somebody else to follow.
  public func sendClock(_ sends: Bool) { chroma_send_clock(core, sends) }

  // MARK: In a host

  /// When a plug-in sounds: always, while a key is held, or while the song moves.
  public enum Plays: UInt32, CaseIterable, Sendable { case always = 0, withKeys = 1, withSong = 2 }
  /// `keysPick` has a key choose the root and the register, and a chord the scale; `followsTempo` has the song lead the
  /// steps. Neither changes a setting.
  public func setHost(_ plays: Plays, keysPick: Bool, followsTempo: Bool) {
    chroma_host(core, ChromaPlays(rawValue: plays.rawValue), keysPick, followsTempo)
    given.withLock { $0.host = (plays, keysPick, followsTempo) }
  }
  /// The audio thread's, between two renders: a MIDI message, heard from the next sample on.
  public func midi(_ status: UInt8, _ a: UInt8, _ b: UInt8) { chroma_midi(core, status, a, b) }
  /// The audio thread's too: where the song is now, in quarter notes. 0 and NaN for what isn't known.
  public func song(tempo: Double, beat: Double, isMoving: Bool) { chroma_song(core, tempo, beat, isMoving) }

  // MARK: A sound from outside

  /// A place for a sound from outside, such as a video's own, in its own rate. From any thread.
  func input(sampleRate: Double) -> EngineInput { EngineInput(chroma_input_create(core, sampleRate)) }
  /// The sound from outside to play beside the engine's own, or none. From any thread, one at a time.
  func plug(_ input: EngineInput?) { chroma_set_input(core, input?.core) }
  /// Seconds by which the master bus holds back every sound.
  public var busDelay: Double { chroma_bus_delay(core) }
  /// How loud it is, 0 to 1, and whether it goes through the scanner's effects.
  public func setInput(level: Double, throughEffects: Bool) { chroma_set_input_level(core, level, throughEffects) }

  /// The audio thread's: fills both sides. `heardAt` is the second the first of the samples is
  /// heard at, on the clock that the MIDI messages are to be dated by.
  public func render(left: UnsafeMutablePointer<Float>, right: UnsafeMutablePointer<Float>, frames: Int, heardAt second: Double? = nil) {
    if let second { chroma_render_at(core, left, right, Int32(frames), second) } else { chroma_render(core, left, right, Int32(frames)) }
  }

  /// Every point's notes on one channel, or a channel for each point.
  public enum MIDIMode: UInt32, Codable, Sendable { case off = 0, one = 1, each = 2 }
  /// Turns the scanner's voices into MIDI notes, on `channel` 0 to 15. The notes that sound are let go of first.
  public func sendMIDI(_ mode: MIDIMode, channel: Int) { chroma_send_midi(core, ChromaMidiMode(rawValue: mode.rawValue), Int32(channel)) }
  /// The messages that wait. For one thread, whichever it is.
  func takeMIDI(_ each: (ChromaMidi) -> Void) {
    withUnsafeTemporaryAllocation(of: ChromaMidi.self, capacity: 64) { some in
      while case let n = Int(chroma_take_midi(core, some.baseAddress, 64)), n > 0 { some[..<n].forEach(each) }
    }
  }

  public func points() -> [ScanPoint] {
    var raw = [ChromaPoint](repeating: ChromaPoint(), count: Int(CHROMA_POINTS))
    _ = chroma_read(core, &raw)
    let picture = given.withLock { $0.picture }
    return raw.enumerated().compactMap { i, p -> ScanPoint? in
      guard p.shown else { return nil }
      return ScanPoint(id: i, x: Double(p.x), y: Double(p.y), hertz: p.hz > 0 ? Double(p.hz) : nil, under: picture?.colour(x: Double(p.x), y: Double(p.y)), loop: p.hz > 0 ? loop(of: i) : [])
    }
  }
  private func loop(of point: Int) -> [SIMD2<Double>] {
    guard mode == "landscape" else { return [] }
    let places = 128
    var xy = [Float](repeating: 0, count: 2 * places)
    let count = Int(chroma_loop(core, Int32(point), &xy, Int32(places)))
    return (0..<count).map { SIMD2(Double(xy[2 * $0]), Double(xy[2 * $0 + 1])) }
  }
  /// What makes the scanner's sound, by its name in a patch: "points" for the scan points' own waves.
  public var mode: String {
    let p = Parameter.named("soundMode")
    return p.choices[Int(self[p])]
  }

  public func scan() -> Scan {
    let playhead = chroma_playhead(core)
    return Scan(points(), playhead: playhead < 0 ? nil : playhead)
  }

  /// The picture's main colors, from low to high: as many as `colourCount` asks for, or fewer.
  public func colors() -> [PictureColor] {
    var raw = [ChromaColour](repeating: ChromaColour(), count: Int(CHROMA_COLOURS))
    let count = Int(chroma_read_colours(core, &raw))
    return raw.prefix(count).map {
      PictureColor(red: Double($0.red) / 255, green: Double($0.green) / 255, blue: Double($0.blue) / 255, share: Double($0.share), instrument: String(cString: $0.instrument))
    }
  }

  /// The step the drone sequencer played last, 0 to 15, or nil before its first.
  public var step: Int? {
    let step = Int(chroma_step(core))
    return step < 0 ? nil : step
  }
  /// Plays one step of one of the sequencer's voices now, on or not, while the engine plays.
  public func playStep(_ step: Int, voice: Int) { chroma_play_step(core, Int32(voice), Int32(step)) }

  /// The loudest sample since the last call, 0 to 1.
  public func peak() -> Double {
    var peak: Float = 0
    chroma_meter(core, &peak, nil)
    return Double(peak)
  }
}

/// Where a sound from outside is handed over, piece by piece, from one thread.
final class EngineInput: @unchecked Sendable {
  fileprivate let core: OpaquePointer
  fileprivate init(_ core: OpaquePointer) { self.core = core }
  deinit { chroma_input_release(core) }

  /// The next piece, whose last sample is due in `ahead` seconds. `isFresh`: it doesn't follow the one before. Never waits.
  func write(left: UnsafePointer<Float>, right: UnsafePointer<Float>, frames: Int, ahead: Double, isFresh: Bool) {
    chroma_input_write(core, left, right, Int32(frames), ahead, isFresh)
  }
}

public enum Note {
  public static let names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"]
  /// The nearest note to a pitch, with its octave: 440 is A4.
  public static func name(hertz: Double) -> String {
    name(midi: Int((69 + 12 * log2(hertz / 440)).rounded()))
  }
  /// 60 is C4.
  public static func name(midi: Int) -> String {
    "\(names[((midi % 12) + 12) % 12])\(Int((Double(midi) / 12).rounded(.down)) - 1)"
  }
}
