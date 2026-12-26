import Foundation

/// Where a patch stands in the browser, as on the web (src/browser/catalogue.ts).
extension Patch {
  /// The ones made to be heard first (2.87).
  private static let start = "Start here"
  private static let instruments = [("fold", "Fold"), ("ladder", "Ladder"), ("string", "String"), ("bell", "Bell")]
  private static let landscape = "Landscape patches, only in the app"
  private static let score = "Score patches, only in the app"
  private static let color = "Color patches, only in the app"
  private static let motion = "Motion and texture patches, only in the app"
  private static let free = "Classic patches, free-flowing", steps = "Classic patches, in steps"

  /// The heading it stands under.
  public var group: String { isShowpiece ? Self.start : kind }

  /// The heading for what it plays. One to start with is still found by it: who types "rack" wants all of them.
  private var kind: String {
    if fields["soundMode"] as? String == "landscape" { return Self.landscape }
    if fields["soundMode"] as? String == "score" { return Self.score }
    if fields["soundMode"] as? String == "colour" { return Self.color }
    if fields["playOnMotion"] as? Bool == true || followsSurface { return Self.motion }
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
    let text = "\(name) \(about) \(group) \(kind) \(plays)"
    return search.split(whereSeparator: \.isWhitespace).allSatisfy { text.localizedStandardContains($0) }
  }

  /// Patches under their headings: the ones to start with, the app's own, then the web's in its order.
  public static func grouped(_ patches: [Patch]) -> [(group: String, patches: [Patch])] {
    let order = [start, landscape, score, color, motion] + instruments.map { "Rack patches, \($0.1)" } + [free, steps], all = Dictionary(grouping: patches, by: \.group)
    return order.compactMap { name in all[name].map { (name, $0) } }
  }
  /// The shipped ones as the browser lists them, to step through.
  public static let inOrder = grouped(shipped).flatMap(\.patches)
}
