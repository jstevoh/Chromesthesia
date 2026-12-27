import ChromaCore
import Foundation

/// A way for the points to move over the picture: the two formulas of a patch, with a name.
///
/// The web lists its forty by name (src/presets/scanPatterns.ts). The app had only the two formulas,
/// at the end of a long page, and the first person to try it asked where the choice was (2.86).
public struct ScanPath: Codable, Equatable, Identifiable, Sendable {
  public let name: String, about: String
  /// The heading it stands under.
  public let kind: String
  public let x: String, y: String
  /// How it was made, if it came out of the maker, to go on from there.
  public let maker: PathMaker?

  public var id: String { "\(kind)/\(name)" }
  public var formulas: [String] { [x, y] }

  public init(name: String, about: String = "", kind: String = ScanPath.yours, x: String, y: String, maker: PathMaker? = nil) {
    self.name = name
    self.about = about
    self.kind = kind
    self.x = x
    self.y = y
    self.maker = maker
  }

  public static let yours = "Yours"
  /// The headings, in the order they are shown.
  public static let kinds = ["Loops", "Spirals and bursts", "Waves", "Lines", "Grids and stars", "Wandering"]
  /// The ones only the app has come first, because they are the ones nobody has seen.
  public static let shipped = read("app-scan-paths") + read("scan-paths")
  /// A few to show before all are asked for: one or two of each kind, the ones that look least like each other.
  public static let few = ["Rose Petals", "Five-Point Star", "Pendulum Wave", "Sunflower", "Typewriter", "Fireflies", "Kaleidoscope", "Planets", "Horizontal Scan", "Circular Orbit"]
    .compactMap { name in shipped.first { $0.name == name } }

  /// What a person types, as the engine reads it: `cos(t)` and `pi` are how anyone writes them, but the web and
  /// the engine share a grammar that knows only `Math.cos(t)` and `Math.PI`, and a saved patch has to play in both.
  public static func spelled(_ typed: String) -> String {
    let names = "sinh?|cosh?|tanh?|asinh?|acosh?|atan[2h]?|expm1|exp|log1p|log2|log10|log|sqrt|cbrt|pow|hypot|abs|sign|floor|ceil|round|trunc|min|max|random"
    return typed
      .replacingOccurrences(of: "(?<![A-Za-z0-9_.])(\(names))\\(", with: "Math.$1(", options: .regularExpression)
      .replacingOccurrences(of: "(?<![A-Za-z0-9_.])(pi|PI|π)(?![A-Za-z0-9_])", with: "Math.PI", options: .regularExpression)
  }

  static func read(_ file: String) -> [ScanPath] {
    guard let url = kitFiles.url(forResource: file, withExtension: "json"), let data = try? Data(contentsOf: url) else { return [] }
    return (try? JSONDecoder().decode([ScanPath].self, from: data)) ?? []
  }

  /// The path that plays, by its formulas: a patch keeps those and no name.
  public static func playing(_ formulas: [String], among own: [ScanPath] = []) -> ScanPath? {
    (own + shipped).first { $0.formulas == formulas }
  }

  /// All of them under their headings, the person's own first.
  public static func grouped(_ own: [ScanPath] = []) -> [(kind: String, paths: [ScanPath])] {
    let all = own + shipped
    return ([yours] + kinds).map { kind in (kind, all.filter { $0.kind == kind }) }.filter { !$0.1.isEmpty }
  }

  /// Where the points are at `time` and were a little before, for a small picture of the path.
  /// A row for each moment, the oldest first; 0 to 1 across the picture and down it. Empty for a
  /// formula that can't be used.
  public static func trail(_ formulas: [String], points: Int = 16, moments: Int = 36, apart: Double = 0.045, until time: Double = 3.1) -> [[CGPoint]] {
    guard formulas.count == 2, points > 0, moments > 0 else { return [] }
    let times = (0..<moments).map { time - Double(moments - 1 - $0) * apart }
    guard let x = places(formulas[0], times, points, 0), let y = places(formulas[1], times, points, 1) else { return [] }
    return (0..<moments).map { m in (0..<points).map { CGPoint(x: x[m * points + $0], y: y[m * points + $0]) } }
  }
  private static func places(_ formula: String, _ times: [Double], _ points: Int, _ axis: Int) -> [Double]? {
    // The size the app scans every picture at.
    let size = [320.0, 180.0]
    var out = [Double](repeating: 0, count: times.count * points)
    guard chroma_trace(formula, times, Int32(times.count), Int32(points), size[0], size[1], &out) else { return nil }
    return out.map { $0 / size[axis] }
  }
}

/// The paths a person saved, the newest first. They stay on this device; a patch carries its path with it.
public struct PathShelf: Equatable, Sendable {
  public static let most = 100
  public private(set) var paths: [ScanPath] = []

  public init() {}
  /// What can't be read, or can't be played, is left out.
  public init(data: Data) {
    let all = OutsideJSON.read(data) as? [Any] ?? []
    paths = all.compactMap { one in
      guard OutsideJSON.canBeWritten(one), let data = try? JSONSerialization.data(withJSONObject: one, options: .fragmentsAllowed), let path = try? JSONDecoder().decode(ScanPath.self, from: data) else { return nil }
      return path.kind == ScanPath.yours && path.formulas.allSatisfy({ $0.utf16.count <= 2000 && chroma_is_formula($0) }) ? path : nil
    }
    paths = Array(paths.prefix(Self.most))
  }
  public func data() -> Data { (try? JSONEncoder().encode(paths)) ?? Data("[]".utf8) }

  /// "My path 1", or the next number that is free.
  public var nextName: String {
    var n = 1
    while paths.contains(where: { $0.name == "My path \(n)" }) { n += 1 }
    return "My path \(n)"
  }
  public var isFull: Bool { paths.count >= Self.most }

  /// Saves over one of the same name. Nil when there is no room.
  @discardableResult
  public mutating func save(_ formulas: [String], as name: String, maker: PathMaker? = nil) -> ScanPath? {
    let clean = PatchFile.clean(name), name = clean.isEmpty ? nextName : clean, before = paths.count
    guard formulas.count == 2 else { return nil }
    paths.removeAll { $0.name == name }
    if paths.count == before && isFull { return nil }
    let path = ScanPath(name: name, x: formulas[0], y: formulas[1], maker: maker?.formulas == formulas ? maker : nil)
    paths.insert(path, at: 0)
    return path
  }
  public mutating func delete(_ path: ScanPath) { paths.removeAll { $0.id == path.id } }
}
