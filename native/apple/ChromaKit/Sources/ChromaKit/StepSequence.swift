import ChromaCore
import Foundation

/// A sequence of the drone sequencer that the app ships with. `fields` are the settings of a
/// patch that it changes: its tempo, its four voices, and the Rack's dials if they play it.
public struct StepSequence: Identifiable, Hashable, @unchecked Sendable { // `fields` is JSON, made once and never changed
  public let name: String
  public let about: String
  public let fields: [String: Any]

  public var id: String { name }
  public static func == (a: StepSequence, b: StepSequence) -> Bool { a.id == b.id }
  public func hash(into hasher: inout Hasher) { hasher.combine(id) }

  public static let shipped: [StepSequence] = contents(of: "sequences").compactMap { one in
    guard let name = one["name"] as? String, let fields = one["data"] as? [String: Any] else { return nil }
    return StepSequence(name: name, about: one["description"] as? String ?? "", fields: fields)
  }
}

extension Patch {
  /// The shipped sequence its own was made from.
  public var sequence: StepSequence? {
    let name = fields["sequencerPreset"] as? String
    return StepSequence.shipped.first { $0.name == name }
  }

  /// The patch with the name of another sequence and its voices, which `Engine.play` has put in it.
  public func named(after next: StepSequence) -> Patch {
    guard next != sequence else { return self }
    var fields = self.fields
    fields["sequencerPreset"] = next.name
    fields[Engine.sequence] = Self.voices(of: fields, namedAsIn: next.fields)
    return Patch(id: id, name: name, about: about, trim: trim, fields: fields)
  }

  /// The names of the sequencer's four voices, or the web's own where the settings have none.
  public static func voiceNames(in fields: [String: Any]) -> [String] {
    let start = Drone.start.fields[Engine.sequence] as? [[String: Any]] ?? [], voices = fields[Engine.sequence] as? [[String: Any]] ?? []
    return (0..<4).map { nth in
      let given = nth < voices.count ? voices[nth]["name"] as? String : nil, usual = nth < start.count ? start[nth]["name"] as? String : nil
      return given ?? usual ?? "Voice \(nth + 1)"
    }
  }
  static func voices(of fields: [String: Any], namedAsIn other: [String: Any]) -> Any? {
    guard let voices = fields[Engine.sequence] as? [[String: Any]] else { return fields[Engine.sequence] }
    return zip(voices, voiceNames(in: other)).map { voice, name in voice.merging(["name": name]) { $1 } }
  }
}

extension Engine {
  /// Plays a shipped sequence, as the web's applySequencerPreset does. `last` is the one before:
  /// without one, the swing is a scene's, and goes.
  public func play(_ sequence: StepSequence, after last: StepSequence?) {
    together {
      for p in Parameter.all where sequence.fields[String(p.key.prefix { $0 != "." })] != nil {
        for place in 0..<p.count { self[p, place] = Self.given(p, place, by: sequence.fields) }
      }
      if last == nil { self[.named("droneSequencerSwing")] = 0 }
      self[.named("isDroneSequencerEnabled")] = 1
    }
  }

  /// A new pattern by chance, in the patch's scale from its root, as the web's Rand button makes it.
  public func shuffleSteps(by chance: inout some RandomNumberGenerator) {
    var notes = [Int32](repeating: 0, count: 12)
    let count = Int(chroma_scale_notes(Int32(self[.named("scaleName")]), &notes)), root = self[.named("rootNoteIndex")]
    let isOn = Parameter.named("droneSequencerVoices.steps"), odds = Parameter.named("droneSequencerVoices.probability"), pitch = Parameter.named("droneSequencerVoices.pitch")
    together {
      for place in 0..<isOn.count {
        self[isOn, place] = Double.random(in: 0..<1, using: &chance) > 0.7 ? 1 : 0
        self[odds, place] = Double.random(in: 0.5..<1, using: &chance)
        self[pitch, place] = root + Double(notes[Int.random(in: 0..<count, using: &chance)]) + Double(Int.random(in: 2...4, using: &chance) * 12)
      }
    }
  }
}
