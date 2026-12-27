import Foundation

/// A drone the app ships with. `fields` are the settings of a patch that it changes.
public struct Drone: Identifiable, Hashable, @unchecked Sendable { // `fields` is JSON, made once and never changed
  /// A preset is the drone's sound alone; a scene brings its volume, bass, room and sequence too.
  /// The start is what plays before any is chosen.
  public enum Kind: String, Sendable { case start, preset, scene }
  public let kind: Kind
  public let name: String
  public let about: String
  /// What brings it to the level of the others, in dB.
  public let trim: Double
  public let fields: [String: Any]

  public var id: String { "\(kind.rawValue):\(name)" }
  public static func == (a: Drone, b: Drone) -> Bool { a.id == b.id }
  public func hash(into hasher: inout Hasher) { hasher.combine(id) }

  private static let all: [Drone] = contents(of: "drones").compactMap { one in
    guard let kind = (one["kind"] as? String).flatMap(Kind.init), let name = one["name"] as? String, let fields = one["data"] as? [String: Any] else { return nil }
    return Drone(kind: kind, name: name, about: one["description"] as? String ?? "", trim: (one["trim"] as? NSNumber)?.doubleValue ?? 0, fields: fields)
  }
  /// Those to choose from: the presets, then the scenes.
  public static let shipped = all.filter { $0.kind != .start }
  static let start = all.first { $0.kind == .start } ?? Drone(kind: .start, name: "", about: "", trim: 0, fields: [:])
}

extension Patch {
  /// The drone's switch and its sequencer's. The rest of what is the drone's has "drone" in its name.
  static let droneSwitches = ["isDroneEnabled", "isDroneSequencerEnabled"]

  /// Whether a setting is the drone's or its sequencer's. "sequenceLength" is the scanner's.
  static func isDrones(_ key: String) -> Bool {
    key.localizedCaseInsensitiveContains("drone") || key.hasPrefix("sequencer") || key == "isSequencerGenerative" || key == "seqRack"
      || EffectSlot.sequencer.contains { key.hasPrefix($0.id) }
  }

  /// The shipped drone its own was made from: a preset, or else a scene.
  public var drone: Drone? {
    let kind = fields["dronePreset"] is String ? Drone.Kind.preset : .scene, name = fields[kind == .preset ? "dronePreset" : "dronePatch"] as? String
    return Drone.shipped.first { $0.kind == kind && $0.name == name }
  }

  /// The patch with the name of another drone, which `Engine.play` has put in it.
  public func named(after next: Drone) -> Patch {
    guard next != drone || (next.kind == .scene && sequence != nil) else { return self }
    var fields = self.fields
    fields["dronePreset"] = next.kind == .preset ? next.name as Any : NSNull()
    fields["dronePatch"] = next.kind == .scene ? next.name as Any : NSNull()
    if next.kind == .scene { // it has a sequence of its own
      fields["sequencerPreset"] = NSNull()
      fields[Engine.sequence] = Self.voices(of: self.fields, namedAsIn: next.fields)
    }
    return Patch(id: id, name: name, about: about, trim: trim, fields: fields)
  }

  /// A shipped patch is the scanner's alone. As on the web, it switches the drone and its sequencer
  /// off and leaves their settings, so that one tap brings it back. One saved or opened has a drone of its own,
  /// and so have the showpieces, whose drums and bass are half of the piece: merged with what played before,
  /// they began with the drone's settings of the last sound and with both switches off.
  public func keepingDrone(of playing: Patch) -> Patch {
    guard Self.shipped.contains(where: { $0.id == id }), !fields.keys.contains(where: Self.isDrones) else { return self }
    let drones = playing.fields.filter { Self.isDrones($0.key) && !Self.droneSwitches.contains($0.key) }
    return Patch(id: id, name: name, about: about, trim: trim, fields: fields.merging(drones) { $1 })
  }
}

extension Engine {
  /// Switches the drone on, or off with its sequencer.
  public func setDrone(_ isOn: Bool) {
    together {
      for key in isOn ? ["isDroneEnabled"] : Patch.droneSwitches { if let p = Parameter.find(key) { self[p] = isOn ? 1 : 0 } }
    }
  }

  /// Plays a shipped drone, as the web's applyDronePreset and applyDronePatch do. What `last`
  /// brought and this one doesn't goes: a scene's volume, bass and room, and either's LFO and
  /// saturation. What was set by hand stays.
  public func play(_ drone: Drone, after last: Drone?) {
    var gone: Set<String> = []
    if drone.kind == .preset {
      let wasScene = last?.kind == .scene
      if wasScene { gone.insert("droneMasterVolume") }
      // A Rack drone has a bass and a room of its own.
      if wasScene || drone.fields["droneRack"] != nil { gone.formUnion(["droneSubAmount", "droneReverbSend"]) }
      for key in ["droneLfoAmount", "droneSaturation"] where drone.fields[key] == nil && last?.fields[key] != nil { gone.insert(key) }
    }
    together {
      for p in Parameter.all {
        let setting = String(p.key.prefix { $0 != "." })
        guard drone.fields[setting] != nil || gone.contains(setting) else { continue }
        for voice in 0..<p.count { self[p, voice] = Self.given(p, voice, by: drone.fields) }
      }
      self[.named("droneTrim")] = drone.trim
      if drone.kind == .preset { self[.named("isDroneEnabled")] = 1 }
    }
  }
}
