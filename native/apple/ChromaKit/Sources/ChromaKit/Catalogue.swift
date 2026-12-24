import Foundation

/// Where a patch stands in the browser, as on the web (src/browser/catalogue.ts).
extension Patch {
  private static let instruments = [("fold", "Fold"), ("ladder", "Ladder"), ("string", "String"), ("bell", "Bell")]
  private static let free = "Classic patches, free-flowing", steps = "Classic patches, in steps"

  /// The heading it stands under.
  public var group: String {
    if let model = (fields["rack"] as? [String: Any])?["model"] as? String, let name = Self.instruments.first(where: { $0.0 == model })?.1 { return "Rack patches, \(name)" }
    return fields["isSequencerEnabled"] as? Bool == true ? Self.steps : Self.free
  }

  /// The Rack instruments it plays, if any.
  public var plays: String {
    guard let rack = fields["rack"] as? [String: Any] else { return "" }
    let used = [rack["model"] as? String, rack["bed"] as? String]
    return Self.instruments.filter { used.contains($0.0) }.map(\.1).joined(separator: ", ")
  }

  /// Every word typed, somewhere in the name, description, heading or instruments.
  public func matches(_ search: String) -> Bool {
    let text = "\(name) \(about) \(group) \(plays)"
    return search.split(whereSeparator: \.isWhitespace).allSatisfy { text.localizedStandardContains($0) }
  }

  /// Patches under their headings, in the web's order.
  public static func grouped(_ patches: [Patch]) -> [(group: String, patches: [Patch])] {
    let order = instruments.map { "Rack patches, \($0.1)" } + [free, steps], all = Dictionary(grouping: patches, by: \.group)
    return order.compactMap { name in all[name].map { (name, $0) } }
  }
}
