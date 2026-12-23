import Foundation

/// A patch in the web app's saved format (src/patch/patchFormat.ts). Its fields are kept as
/// they came, also those the engine can't play yet, so that nothing is lost on the way through.
public struct Patch: Identifiable, @unchecked Sendable { // `fields` is JSON, made once and never changed
  public var id: String { name }
  public let name: String
  public let about: String
  /// What brings it to the level of the other patches, in dB (src/audio/levels.ts). It isn't
  /// in a saved patch, which has the name of the shipped one it was made from in `patchName`.
  public let trim: Double
  public let fields: [String: Any]

  public init(name: String, about: String = "", trim: Double = 0, fields: [String: Any]) {
    self.name = name
    self.about = about
    self.trim = trim
    self.fields = fields
  }

  /// The patches the app ships with, First Light in front.
  public static let shipped: [Patch] = {
    guard let url = Bundle.module.url(forResource: "patches", withExtension: "json"), let data = try? Data(contentsOf: url),
      let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
    else { return [] }
    return list.compactMap { one in
      guard let name = one["name"] as? String, let fields = one["data"] as? [String: Any] else { return nil }
      return Patch(name: name, about: one["description"] as? String ?? "", trim: (one["trim"] as? NSNumber)?.doubleValue ?? 0, fields: fields)
    }
  }()
}

extension Engine {
  /// The device's own settings, which stay as they are when a patch loads.
  public static let deviceKeys: Set<String> = ["volume", "limiterCeiling"]

  /// Plays a patch. What it doesn't say goes back to its usual value; what makes no sense is
  /// left out and the rest still loads, as on the web.
  public func load(_ patch: Patch) {
    together(fresh: true) {
      for p in Parameter.all where !Self.deviceKeys.contains(p.key) {
        for voice in 0..<p.count { self[p, voice] = value(of: p, voice: voice, in: patch) ?? p.usual }
      }
      self[.named("scannerTrim")] = patch.trim
      for (key, axis) in [("formulaX", Axis.x), ("formulaY", .y)] {
        if let text = patch.fields[key] as? String { try? setFormula(text, for: axis) }
      }
    }
  }

  private func value(of p: Parameter, voice: Int, in patch: Patch) -> Double? {
    if let chooser = p.effect {
      // An effect's sliders have names in a patch and numbers in the engine.
      let effect = Int(value(of: chooser, voice: 0, in: patch) ?? chooser.usual)
      guard let slider = p.slider(voice, of: effect) else { return nil }
      return ((patch.fields[p.key] as? [String: Any])?[slider.key] as? NSNumber)?.doubleValue ?? slider.usual
    }
    var found: Any? = patch.fields
    for part in p.key.split(separator: ".") { // "rack.cables.from" is in each of the Rack's cables
      found = (found as? [String: Any])?[String(part)]
      if let list = found as? [Any] {
        guard p.count > 1, voice < list.count else { return nil }
        found = list[voice]
      }
    }
    if !p.choices.isEmpty {
      let name = (found as? String) ?? (found as? NSNumber)?.stringValue
      return name.flatMap(p.choices.firstIndex(of:)).map(Double.init)
    }
    return (found as? NSNumber)?.doubleValue // true and false are 1 and 0
  }
}
