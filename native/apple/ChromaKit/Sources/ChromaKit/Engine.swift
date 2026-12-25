import ChromaCore
import Foundation

/// One of the engine's numbers, by its name in a saved patch.
public struct Parameter: Identifiable, Hashable, Sendable {
  public let id: Int
  public let key: String
  /// 1, or one for each voice.
  public let count: Int
  public let range: ClosedRange<Double>
  public let usual: Double
  /// The names of its choices, in the order of their numbers; empty for a plain number or switch.
  public let choices: [String]

  public static let all: [Parameter] = (0..<Int(chroma_param_count())).map { nth in
    let info = chroma_param_info(Int32(nth))
    var choices: [String] = []
    while let name = chroma_param_choice(info.id, Int32(choices.count)) { choices.append(String(cString: name)) }
    return Parameter(id: Int(info.id), key: String(cString: info.key), count: Int(info.count), range: info.min...info.max, usual: info.usual, choices: choices)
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
}

/// The sound engine. `render` belongs to the audio thread; everything else to the main one.
public final class Engine: @unchecked Sendable {
  public enum Axis: Int32, Sendable { case x = 0, y = 1 }
  public struct FormulaError: Error, Equatable { public let why: String }

  private let core: OpaquePointer
  public let sampleRate: Double

  public init(sampleRate: Double) {
    self.sampleRate = sampleRate
    core = chroma_create(sampleRate)
  }
  deinit { chroma_destroy(core) }

  public subscript(parameter: Parameter, voice: Int = 0) -> Double {
    get { chroma_get(core, Int32(parameter.id), Int32(voice)) }
    set { chroma_set(core, Int32(parameter.id), Int32(voice), newValue) }
  }

  /// Changes made inside are heard together. `fresh` forgets the pitches of the patch before.
  public func together(fresh: Bool = false, _ changes: () -> Void) {
    chroma_begin(core)
    changes()
    chroma_end(core, fresh)
  }

  public func setFormula(_ text: String, for axis: Axis) throws(FormulaError) {
    var why = [CChar](repeating: 0, count: 256)
    if !chroma_set_formula(core, axis.rawValue, text, &why, why.count) {
      throw FormulaError(why: String(decoding: why.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }, as: UTF8.self))
    }
  }

  /// This one may come from any thread, one at a time.
  public func setPicture(_ pixels: Pixels) {
    pixels.rgba.withUnsafeBufferPointer { chroma_set_picture(core, $0.baseAddress, Int32(pixels.width), Int32(pixels.height)) }
  }

  /// A place for a sound from outside, such as a video's own, in its own rate. From any thread.
  func input(sampleRate: Double) -> EngineInput { EngineInput(chroma_input_create(core, sampleRate)) }
  /// The sound from outside to play beside the engine's own, or none. From any thread, one at a time.
  func plug(_ input: EngineInput?) { chroma_set_input(core, input?.core) }
  /// How loud it is, 0 to 1, and whether it goes through the scanner's effects.
  public func setInput(level: Double, throughEffects: Bool) { chroma_set_input_level(core, level, throughEffects) }

  public func setPlaying(_ playing: Bool) { chroma_set_playing(core, playing) }

  /// The audio thread's: fills both sides.
  public func render(left: UnsafeMutablePointer<Float>, right: UnsafeMutablePointer<Float>, frames: Int) {
    chroma_render(core, left, right, Int32(frames))
  }

  public func points() -> [ScanPoint] {
    var raw = [ChromaPoint](repeating: ChromaPoint(), count: Int(CHROMA_POINTS))
    _ = chroma_read(core, &raw)
    return raw.enumerated().compactMap { i, p in
      p.shown ? ScanPoint(id: i, x: Double(p.x), y: Double(p.y), hertz: p.hz > 0 ? Double(p.hz) : nil) : nil
    }
  }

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
    let midi = Int((69 + 12 * log2(hertz / 440)).rounded())
    return "\(names[((midi % 12) + 12) % 12])\(Int((Double(midi) / 12).rounded(.down)) - 1)"
  }
}
