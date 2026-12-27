import Foundation

/// Makes a scan path out of a shape and a few sliders, for a person who doesn't write formulas.
///
/// What comes out is two formulas like any others, so that a patch, a link and the web play it with
/// nothing new to learn. Every shape stays inside the picture whatever the sliders say: the wobble
/// takes its room from the shape. Nothing reads a formula back into sliders.
public struct PathMaker: Codable, Equatable, Sendable {
  public enum Shape: String, Codable, CaseIterable, Sendable {
    case circle, eight, flower, star, spiral, wave, across, down, grid
    public var name: String {
      switch self {
      case .circle: "Circle"
      case .eight: "Figure eight"
      case .flower: "Flower"
      case .star: "Star"
      case .spiral: "Spiral"
      case .wave: "Wave"
      case .across: "Line across"
      case .down: "Line down"
      case .grid: "Grid"
      }
    }
    /// What `detail` counts, and how far it goes. Nil if the shape has nothing to count.
    public var detail: (name: String, range: ClosedRange<Int>)? {
      switch self {
      case .circle, .eight, .across, .down: nil
      case .flower: ("Petals", 2...9)
      case .star: ("Tips", 3...11)
      case .spiral: ("Turns", 1...6)
      case .wave: ("Waves", 1...6)
      case .grid: ("Columns", 2...8)
      }
    }
  }

  public var shape = Shape.flower
  /// Parts of the picture's width and height.
  public var width = 0.8, height = 0.9
  public var detail = 5
  /// 0 keeps all points together, 1 shares them out over the whole path.
  public var spread = 1.0
  public var wobble = 0.0
  public var backwards = false

  public init() {}

  public var formulas: [String] {
    let wide = kept(width, 0.1...1), high = kept(height, 0.1...1), loose = kept(wobble, 0...1), apart = kept(spread, 0...1), way = backwards ? "-" : ""
    let count = shape.detail.map { min(max(detail, $0.range.lowerBound), $0.range.upperBound) } ?? 1
    // Round the whole path once, from the first point to the sixteenth, when they are spread out.
    func round(_ speed: Double, _ times: Int = 1) -> String { "(\(way)t*\(short(speed)) + i/n*\(short(apart * Double(times))) * Math.PI*2)" }
    // The same for what runs from one end to the other and starts again.
    func along(_ speed: Double) -> String { "((t*\(short(speed)) + i/n*\(short(apart))) % 1)" }
    let row = "((i + 0.5)/n*2 - 1)", x: String, y: String
    switch shape {
    case .circle:
      let p = round(0.6)
      (x, y) = ("Math.cos\(p)", "Math.sin\(p)")
    case .eight:
      let p = round(0.6)
      (x, y) = ("Math.sin\(p)", "Math.sin(2*\(p))")
    case .flower:
      let p = round(0.4), out = "(0.55 + 0.45*Math.cos(\(count)*\(p)))"
      (x, y) = ("\(out)*Math.cos\(p)", "\(out)*Math.sin\(p)")
    case .star:
      // A hypocycloid: two turns against each other. They have to share no divisor, or a star of
      // six tips would be a triangle drawn twice.
      let near = (1...max(1, (count - 1) / 2)).last { Self.common($0, count) == 1 } ?? 1, far = count - near
      let p = round(0.3), a = short(Double(far) / Double(count)), b = short(Double(near) / Double(count))
      (x, y) = ("(\(a)*Math.cos(\(near)*\(p)) + \(b)*Math.cos(\(far)*\(p)))", "(\(a)*Math.sin(\(near)*\(p)) - \(b)*Math.sin(\(far)*\(p)))")
    case .spiral:
      let out = backwards ? "(1 - \(along(0.12)))" : along(0.12), turn = "(\(out)*\(count) * Math.PI*2)"
      (x, y) = ("\(out)*Math.cos\(turn)", "\(out)*Math.sin\(turn)")
    case .wave: (x, y) = (row, "Math.sin\(round(1.2, count))")
    case .across: (x, y) = ("\(backwards ? "(1 - 2*" : "(2*")\(along(0.25))\(backwards ? ")" : " - 1)")", row)
    case .down: (x, y) = (row, "\(backwards ? "(1 - 2*" : "(2*")\(along(0.25))\(backwards ? ")" : " - 1)")")
    case .grid:
      let rows = (16 + count - 1) / count, sway = short(apart * 0.9)
      // Each point circles in its own cell, as wide as the points are spread.
      (x, y) = ("((Math.floor(i) % \(count) + 0.5 + \(short(apart * 0.45))*Math.cos(\(way)t + i*0.8))/\(count)*2 - 1)",
        "((Math.floor(i/\(count)) + 0.5 + \(sway)*0.5*Math.sin(\(way)t + i*0.8))/\(rows)*2 - 1)")
    }
    func whole(_ shape: String, _ side: String, _ size: Double, _ shake: String) -> String {
      let room = size / 2, own = room * (1 - 0.4 * loose), start = "\(side)/2 + \(side)*\(short(own))*\(shape)"
      return loose < 0.005 ? start : "\(start) + \(side)*\(short(room - own))*\(shake)"
    }
    return [whole(x, "w", wide, "Math.sin(t*1.3 + i*1.9)"), whole(y, "h", high, "Math.cos(t*1.1 + i*2.3)")]
  }

  private func kept(_ value: Double, _ range: ClosedRange<Double>) -> Double { value.isFinite ? min(max(value, range.lowerBound), range.upperBound) : range.lowerBound }
  /// Three decimals at most, with a dot whatever the language of the device.
  private func short(_ value: Double) -> String {
    let whole = Int((value * 1000).rounded()), part = whole % 1000
    if part == 0 { return "\(whole / 1000)" }
    var digits = String(1000 + part).dropFirst()
    while digits.last == "0" { digits.removeLast() }
    return "\(whole / 1000).\(digits)"
  }
  private static func common(_ a: Int, _ b: Int) -> Int { b == 0 ? a : common(b, a % b) }
}
