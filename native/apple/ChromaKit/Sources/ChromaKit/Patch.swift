import Foundation

/// A patch in the web app's saved format (src/patch/patchFormat.ts). Its fields are kept as
/// they came, also those the engine can't play yet, so that nothing is lost on the way through.
public struct Patch: Identifiable, @unchecked Sendable { // `fields` is JSON, made once and never changed
  /// A shipped patch's is its name; one that a person saved has one of its own.
  public let id: String
  public let name: String
  public let about: String
  /// What brings it to the level of the other patches, in dB (src/audio/levels.ts). A saved
  /// patch has that of the shipped one it was made from, whose name is in its `patchName`.
  public let trim: Double
  /// One of those that show what the app can do, which stand first in the browser.
  public let isShowpiece: Bool
  public let fields: [String: Any]

  public init(id: String? = nil, name: String, about: String = "", trim: Double? = nil, isShowpiece: Bool = false, fields: [String: Any]) {
    self.id = id ?? name
    self.name = name
    self.about = about
    self.trim = trim ?? Self.trim(in: fields)
    self.isShowpiece = isShowpiece
    self.fields = fields
  }

  /// The path of its points along one axis, or the web's own for a patch that has none.
  public func formula(_ axis: Engine.Axis) -> String {
    let key = axis == .x ? "formulaX" : "formulaY"
    return fields[key] as? String ?? PatchFormat.web.start[key] ?? ""
  }

  /// As on the web: a patch made from none of the shipped ones, or from one that is gone, has
  /// the trim of the plain settings.
  private static func trim(in fields: [String: Any]) -> Double {
    guard let from = fields["patchName"] else { return 0 }
    let name = (from as? String).map { PatchFormat.web.renamed[$0] ?? $0 }
    return shipped.first { $0.name == name }?.trim ?? PatchFormat.web.plainTrim
  }

  /// The patches the app ships with, First Light in front: the web's, and the app's own.
  public static let shipped = web + own
  /// Those that the web has too.
  static let web = patches(in: "patches")
  /// Those that play what only the app can. A setting that one of them doesn't give is where it starts.
  static let own = patches(in: "app-patches")
  private static func patches(in file: String) -> [Patch] { contents(of: file).compactMap { one in
    guard let name = one["name"] as? String, let fields = one["data"] as? [String: Any] else { return nil }
    return Patch(name: name, about: one["description"] as? String ?? "", trim: (one["trim"] as? NSNumber)?.doubleValue ?? 0, isShowpiece: one["showpiece"] as? Bool ?? false, fields: fields)
  } }
}

/// The list in one of the kit's files.
func contents(of file: String) -> [[String: Any]] {
  guard let url = kitFiles.url(forResource: file, withExtension: "json"), let data = try? Data(contentsOf: url) else { return [] }
  return (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
}

extension Engine {
  /// The device's own settings, which stay as they are when a patch loads.
  public static let deviceKeys: Set<String> = ["volume", "limiterCeiling"]
  /// What a saved patch has no place for.
  static let unsavedKeys = deviceKeys.union(["scannerTrim", "droneTrim"])
  /// The settings of a patch that the web's format doesn't have, such as "soundMode". They are saved under their
  /// own names like the others; the web leaves them out, and plays the rest.
  static let ownKeys = Set(settings.keys).subtracting(PatchFormat.web.order)

  /// Plays a patch. What it doesn't say goes back to where it starts; what makes no sense is
  /// left out and the rest still loads, as on the web.
  public func load(_ patch: Patch) {
    together(fresh: true) {
      for p in Parameter.all where !Self.deviceKeys.contains(p.key) {
        for voice in 0..<p.count { self[p, voice] = Self.given(p, voice, by: patch.fields) }
      }
      self[.named("scannerTrim")] = patch.trim
      self[.named("droneTrim")] = patch.drone?.trim ?? 0
      let plain = Patch(name: "", fields: [:])
      for axis in [Axis.x, .y] where (try? setFormula(patch.formula(axis), for: axis)) == nil { try? setFormula(plain.formula(axis), for: axis) }
    }
  }

  /// The patch with every control as it is now, to save or to send. What the engine doesn't
  /// know is kept as it came, and so is a number nobody moved.
  public func sound(of patch: Patch) -> Patch {
    var fields = patch.fields
    // What only the app has is written once it is used: the web tells people of settings that it leaves out.
    for (key, parts) in Self.settings where (fields[key] == nil && !Self.ownKeys.contains(key)) || isMoved(parts, from: patch) {
      // Another effect has other sliders: the last one's go.
      fields[key] = written(key, parts, over: hasOtherEffect(parts, than: patch) ? nil : fields[key])
    }
    return Patch(id: patch.id, name: patch.name, about: patch.about, trim: patch.trim, fields: fields)
  }
  /// Whether a control has moved since this patch was loaded.
  public func isMoved(from patch: Patch) -> Bool { Self.settings.values.contains { isMoved($0, from: patch) } }

  /// The engine's numbers by the setting of a patch that they are part of.
  private static let settings = Dictionary(grouping: Parameter.all.filter { !unsavedKeys.contains($0.key) }) { String($0.key.prefix { $0 != "." }) }

  private func hasOtherEffect(_ parts: [Parameter], than patch: Patch) -> Bool {
    parts.first?.effect.map { isMoved([$0], from: patch) } ?? false
  }
  private func isMoved(_ parts: [Parameter], from patch: Patch) -> Bool {
    hasOtherEffect(parts, than: patch) || parts.contains { p in
      (0..<p.count).contains { voice in
        self[p, voice] != min(p.range.upperBound, max(p.range.lowerBound, Self.given(p, voice, by: patch.fields)))
      }
    }
  }

  static let sequence = "droneSequencerVoices"

  private func written(_ key: String, _ parts: [Parameter], over old: Any?) -> Any {
    if let p = parts.first, let chooser = p.effect {
      var sliders = old as? [String: Any] ?? [:]
      for nth in 0..<p.count { if let slider = p.slider(nth, of: Int(self[chooser])) { sliders[slider.key] = self[p, nth] } }
      return sliders
    }
    func word(_ p: Parameter, _ voice: Int) -> Any {
      let v = self[p, voice]
      if p.isSwitch { return v >= 0.5 }
      guard !p.choices.isEmpty else { return v }
      let name = p.choices[Int(v)]
      if let number = Int(name) { return number } // 64, 128 or 256 rows of a score
      return name
    }
    /// `path` is what is left of the parameter's name. "droneVoices.adsr.attack" is in each of the
    /// drone's voices, and "rack.cables.from" in each of the Rack's cables. The last of
    /// "droneSequencerVoices.pitch" is a list, of the voice's steps.
    func put(_ p: Parameter, at path: ArraySlice<String>, voice: Int? = nil, over old: Any?) -> Any {
      if p.count > 1, voice == nil, path.first != "cables" {
        let list = old as? [Any] ?? []
        return (0..<p.lists).map { put(p, at: path, voice: $0, over: $0 < list.count ? list[$0] : nil) }
      }
      guard let part = path.first else {
        guard p.hasSteps, let voice else { return word(p, voice ?? 0) }
        return (0..<Parameter.steps).map { word(p, voice * Parameter.steps + $0) }
      }
      var group = old as? [String: Any] ?? [:]
      group[part] = put(p, at: path.dropFirst(), voice: voice, over: group[part])
      return group
    }
    let all = parts.reduce(old) { put($1, at: $1.key.split(separator: ".").map(String.init).dropFirst(), over: $0) }
    if key == Self.sequence, let voices = all as? [[String: Any]] {
      // The web's grid has a name for each voice, and takes none without.
      return zip(voices, Patch.voiceNames(in: [:])).map { voice, name in voice.merging(["name": name]) { given, _ in given } }
    }
    guard key == "rack" || key.hasSuffix("Rack"), var rack = all as? [String: Any] else { return all ?? NSNull() as Any }
    if rack["model"] as? String == "none" { return NSNull() } // the Classic oscillators
    let cables = (rack["cables"] as? [[String: Any]] ?? []).filter { ($0["amount"] as? Double ?? 0) != 0 }
    if cables.isEmpty { rack["cables"] = nil } else { rack["cables"] = cables }
    return rack
  }

  /// Whether a patch's setting makes sense to the engine: all of a group or a list, or none of
  /// it, as on the web. True for one it has no number for.
  static func canRead(_ key: String, _ value: Any) -> Bool {
    if Look.keys.contains(key) { return Look.canRead(key, value) }
    if settings[key]?.first?.effect != nil { // an effect's sliders, by name: any names, as on the web
      guard let sliders = value as? [String: Any], sliders.count <= 16 else { return false }
      return sliders.allSatisfy { name, at in name.utf16.count <= 40 && (at as? NSNumber).map { !$0.isSwitch } ?? false }
    }
    for p in settings[key] ?? [] where !p.key.contains("ack.cables.") && !p.key.hasSuffix("ack.rate") { // older saves have none
      // The switches of fewer than 16 points: a patch from when 8 was the most of them has only 8.
      let few = key == "fewVoicesOn", listed = (value as? [Any])?.count ?? 0
      if p.count > 1, !((few ? 8 : p.lists)...p.lists).contains(listed) { return false }
      if p.hasSteps, let voices = value as? [[String: Any]], let part = p.key.split(separator: ".").last {
        guard voices.allSatisfy({ ($0[String(part)] as? [Any])?.count == Parameter.steps }) else { return false }
      }
      let isSwitch = p.isSwitch
      for voice in 0..<(few ? listed : p.count) {
        guard let found = found(p, voice: voice, in: [key: value]) else { return false }
        if p.choices.isEmpty { guard let number = found as? NSNumber, number.isSwitch == isSwitch else { return false } }
        // A name for a name, and a number for a score's rows.
        else if (found is String) == (Int(p.choices[0]) != nil) || Self.value(of: p, voice: voice, in: [key: value]) == nil { return false }
      }
    }
    guard key == sequence else { return true }
    return (value as? [[String: Any]])?.allSatisfy { ($0["name"] as? String).map { $0.utf16.count <= 80 } ?? false } ?? false
  }

  /// Whether a setting is as in a patch that doesn't say.
  static func isUsual(_ key: String, _ value: Any) -> Bool {
    (settings[key] ?? []).allSatisfy { p in (0..<p.count).allSatisfy { given(p, $0, by: [key: value]) == given(p, $0, by: [:]) } }
  }

  private static func found(_ p: Parameter, voice: Int, in fields: [String: Any]) -> Any? {
    var found: Any? = fields
    // A list in a voice holds its steps: "droneSequencerVoices.pitch" has sixteen in each of four voices.
    var places = p.hasSteps ? [voice / Parameter.steps, voice % Parameter.steps] : p.count > 1 ? [voice] : []
    for part in p.key.split(separator: ".") { // "rack.cables.from" is in each of the Rack's cables
      found = (found as? [String: Any])?[String(part)]
      if let list = found as? [Any] {
        guard let place = places.first, place < list.count else { return nil }
        found = list[place]
        places.removeFirst()
      }
    }
    return found
  }
  /// Where a patch, or a drone, puts a number: where the web starts it if they don't say.
  static func given(_ p: Parameter, _ voice: Int, by fields: [String: Any]) -> Double {
    value(of: p, voice: voice, in: fields) ?? value(of: p, voice: voice, in: Drone.start.fields) ?? p.usual
  }
  private static func value(of p: Parameter, voice: Int, in fields: [String: Any]) -> Double? {
    if let chooser = p.effect {
      // An effect's sliders have names in a patch and numbers in the engine.
      let effect = Int(value(of: chooser, voice: 0, in: fields) ?? chooser.usual)
      guard let slider = p.slider(voice, of: effect) else { return nil }
      return ((fields[p.key] as? [String: Any])?[slider.key] as? NSNumber)?.doubleValue ?? slider.usual
    }
    let found = found(p, voice: voice, in: fields)
    if !p.choices.isEmpty {
      let name = (found as? String) ?? (found as? NSNumber)?.stringValue
      return name.flatMap(p.choices.firstIndex(of:)).map(Double.init)
    }
    return (found as? NSNumber)?.doubleValue // true and false are 1 and 0
  }
}

extension Parameter {
  /// true or false in a saved patch, not a number.
  var isSwitch: Bool { PatchFormat.web.switches.contains(key) || (Engine.ownKeys.contains(key) && isStepped && choices.isEmpty && range == 0...1) }
}
