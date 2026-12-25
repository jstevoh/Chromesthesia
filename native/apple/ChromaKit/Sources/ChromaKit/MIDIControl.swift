import Foundation

/// Something a MIDI knob can move. The list, its names and its ranges are the web's
/// (src/midi/targets.ts, by scripts/native/resources.mjs).
public struct MIDITarget: Identifiable, Hashable, Decodable, Sendable {
  public let id, name: String
  /// The engine's number, and which one of it.
  let key: String
  public let nth: Int
  let min, max, step: Double
  /// Whether equal turns multiply it.
  let log: Bool
  /// The controller it answers to before anything is learned.
  let usual: Int?

  /// Those the engine has a number for.
  public static let all = MIDITable.web.targets.filter { Parameter.find($0.key) != nil }
  public var parameter: Parameter { .named(key) }

  /// A value as a knob's travel, 0 to 1.
  func knob(at value: Double) -> Double {
    let travel = log ? Foundation.log(Swift.max(min, value) / min) / Foundation.log(max / min) : (value - min) / (max - min)
    return Swift.min(1, Swift.max(0, travel))
  }
  /// A knob's travel as the value, on its steps or on larger ones.
  func value(at knob: Double, step larger: Double? = nil) -> Double {
    let by = larger ?? step, travel = Swift.min(1, Swift.max(0, knob))
    let value = log ? min * pow(max / min, travel) : min + (max - min) * travel
    let low = min > 0 && by > min ? by : min
    let stepped = Swift.max(low, Swift.min(max, (value / by + 0.5).rounded(.down) * by))
    return (stepped * 1e6).rounded() / 1e6
  }
}

struct MIDITable: Decodable, Sendable {
  struct Scale: Decodable, Sendable { let name: String, notes: [Int] }
  let targets: [MIDITarget], scales: [Scale]

  static let web: MIDITable = {
    guard let url = Bundle.module.url(forResource: "midi", withExtension: "json"), let data = try? Data(contentsOf: url),
      let table = try? JSONDecoder().decode(MIDITable.self, from: data)
    else { preconditionFailure("the app is missing midi.json") }
    return table
  }()
}

/// Which knob moves what, learning a new one, and soft takeover: src/midi/controlIn.ts. A knob
/// does nothing until it reaches the control's present value, so a control never jumps when a
/// patch or a finger has moved it since.
public struct MIDIKnobs: Sendable {
  /// A controller's number, on one channel (0 to 15) or on any.
  public struct Binding: Codable, Hashable, Sendable {
    public let cc: Int, channel: Int?
    public init(cc: Int, channel: Int? = nil) { self.cc = cc; self.channel = channel }
  }
  private struct Hold: Sendable {
    /// Where the knob stands, once it has moved.
    var knob: Double?
    /// The value it last gave the control. While the control still has it, the knob holds it.
    var gave: Double?
  }
  private static let reached = 3.0 / 127 // this close to the control's value, the knob takes hold

  public private(set) var bindings: [String: Binding]
  /// The control that takes the next knob moved.
  public var learning: MIDITarget.ID?
  private var holds: [String: Hold] = [:]

  public static let usual = Dictionary(uniqueKeysWithValues: MIDITable.web.targets.compactMap { t in t.usual.map { (t.id, Binding(cc: $0)) } })
  public init(bindings: [String: Binding] = Self.usual) { self.bindings = bindings }

  private func holds(_ id: String, at value: Double) -> Bool { holds[id]?.gave.map { abs($0 - value) < 1e-6 } ?? false }

  /// Whether the knob for this control has moved and is still short of its value.
  public func isWaiting(_ target: MIDITarget, at value: Double) -> Bool { holds[target.id]?.knob != nil && !holds(target.id, at: value) }

  /// One knob, one control: it is taken from whatever had it. Without one the control is freed.
  public mutating func bind(_ id: MIDITarget.ID, to binding: Binding?) {
    if let binding {
      bindings = bindings.filter { _, b in b.cc != binding.cc || (b.channel != nil && binding.channel != nil && b.channel != binding.channel) }
    }
    bindings[id] = binding
    holds[id] = nil
  }

  /// A controller's message. `value` tells where a control stands now, nil for one that isn't
  /// there, and `set` moves it. `steps` are larger steps for a control.
  public mutating func turn(cc: Int, channel: Int, to data: Int, among targets: [MIDITarget] = MIDITarget.all, steps: [String: Double] = [:], value: (MIDITarget) -> Double?, set: (MIDITarget, Double) -> Void) {
    guard cc < 120 else { return } // channel mode messages, not knobs
    let knob = Double(data) / 127
    if let id = learning {
      bind(id, to: Binding(cc: cc, channel: channel))
      holds[id] = Hold(knob: knob) // where it stands, to turn from
      learning = nil
      return
    }
    for target in targets {
      guard let b = bindings[target.id], b.cc == cc, b.channel == nil || b.channel == channel else { continue }
      let before = holds[target.id]?.knob
      holds[target.id, default: Hold()].knob = knob
      guard let now = value(target) else { continue }
      if !holds(target.id, at: now) {
        let at = target.knob(at: now), passed = before.map { ($0 - at) * (knob - at) <= 0 } ?? false
        guard passed || abs(knob - at) <= Self.reached else { continue }
      }
      let next = target.value(at: knob, step: steps[target.id])
      holds[target.id]?.gave = next
      set(target, next)
    }
  }
}

/// A keyboard that picks the key: src/midi/keys.ts. One key is the root. Three or more held
/// together are a chord: its lowest key is the root, and the scale the smallest that has all its notes.
public struct MIDIKey: Equatable, Sendable {
  /// 0 to 11, from C.
  public let root: Int
  public let scale: String?
  public let hertz: Double

  public init(held: [Int], pressed: Int) {
    let isChord = Set(held).count >= 3, low = isChord ? held.min() ?? pressed : pressed
    if isChord {
      let notes = Set(held.map { ($0 - low) % 12 })
      let fits = MIDITable.web.scales.filter { $0.name != "Chromatic" && notes.isSubset(of: $0.notes) }
      scale = fits.min { $0.notes.count < $1.notes.count }?.name // the first of the smallest
    } else { scale = nil }
    root = low % 12
    var note = low
    while note < 28 { note += 12 } // E1 to B4: where sixteen voices above the root can be heard
    while note > 71 { note -= 12 }
    hertz = 440 * pow(2, Double(note - 69) / 12)
  }
}

extension Engine {
  /// Where a control that MIDI moves stands. nil for the slider of an effect that isn't there.
  public func value(of target: MIDITarget) -> Double? {
    let p = target.parameter
    if let effect = p.effect, p.slider(target.nth, of: Int(self[effect])) == nil { return nil }
    return self[p, target.nth]
  }
}
