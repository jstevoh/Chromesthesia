import Foundation

extension Patch {
  /// Whether something in it follows edges, texture or the size of areas.
  var followsSurface: Bool {
    let own: Set = ["edges", "texture", "size"]
    return (fields["voiceMappings"] as? [[String: String]] ?? []).contains { !own.isDisjoint(with: $0.values) }
  }
}

/// Edges, texture and the size of areas in the sound (core/src/surface.hpp): the app's own, not on the web.
extension Engine {
  /// The parts of the sound that follow them, and what each follows. Pitch, loudness and place stay as they were.
  static let surface = [("cutoff", "edges"), ("q", "texture"), ("decay", "size"), ("release", "size")]
    .map { (part: Parameter.named("voiceMappings.\($0)"), trait: $1) }

  /// Whether every voice follows all of them.
  public var hearsSurface: Bool {
    Self.surface.allSatisfy { part, trait in (0..<part.count).allSatisfy { part.choices[Int(self[part, $0])] == trait } }
  }

  /// Off, those parts follow again what `patch` has them follow, or what most patches do where that is the same trait.
  public func hearSurface(_ on: Bool, else patch: Patch) {
    together {
      for (part, trait) in Self.surface {
        guard let own = part.choices.firstIndex(of: trait).map(Double.init) else { continue }
        for voice in 0..<part.count {
          let before = Self.given(part, voice, by: patch.fields)
          self[part, voice] = on ? own : before == own ? part.usual : before
        }
      }
    }
  }
}
