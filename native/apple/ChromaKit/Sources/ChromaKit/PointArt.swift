import Foundation

/// How the points are drawn. The colours come from the look; the rest is this device's choice.
public struct PointStyle: Equatable, Sendable {
  public var palette: [RGB]
  /// Each point in the opposite of the colour under it.
  public var isAuto = false
  /// As in the patch, 1 to 30: how much of the picture one point reads.
  public var size = 1.0
  /// The points at all, the line through them, and the names of their notes.
  public var points = true, lines = true, names = true
  /// For someone who asked their device for less motion: no trails, and nothing that beats or turns.
  public var calm = false

  public init(_ look: Look, size: Double = 1) {
    palette = look.palette
    isAuto = look.isAuto
    self.size = size
  }
  public init() { self.init(Look()) }
}

/// The scan points, their trails and the line through them, as shapes. The screen and a film
/// both draw these, so a film looks as the app did. After the web's src/components/ScanningVisuals.tsx.
public struct PointArt: Sendable {
  public enum Shape: Equatable, Sendable {
    case line([CGPoint], width: Double), dots([CGPoint], radius: Double), ring(CGPoint, radius: Double, width: Double)
    /// Full in the middle and gone at the edge.
    case glow(CGPoint, radius: Double)
  }
  public struct Mark: Equatable, Sendable {
    public let shape: Shape
    public let colour: RGB
    public let alpha: Double
  }

  /// What was drawn a moment ago, to leave behind: when, and the points that sounded, by colour.
  private var past: [(at: Double, dots: [(colour: RGB, places: [CGPoint])])] = []
  private var places = NamePlaces()
  /// A trail fades to a third in this time, and is let go after `kept`.
  private static let fade = 0.16, kept = 0.42, apart = 0.03

  public init() {}

  /// How much larger than usual a point is drawn.
  private static func grown(_ style: PointStyle) -> Double { max(1, style.size * 0.375) }

  /// The notes' names and the boxes they stand in, each beside its point. `clear` is what must not be
  /// covered, and `width` how wide a name is written. They keep off the line that a score is read by.
  public mutating func names(_ points: [ScanPoint], in space: CGSize, clear: [CGRect] = [], _ style: PointStyle, playhead: Double? = nil, width: (String) -> Double) -> [(name: String, box: CGRect)] {
    guard style.points, style.names else { return [] }
    var names: [Int: String] = [:]
    let named = points.compactMap { point -> (id: Int, at: CGPoint, width: Double)? in
      guard let hertz = point.hertz else { return nil }
      let name = Note.name(hertz: hertz)
      names[point.id] = name
      return (point.id, CGPoint(x: min(1, max(0, point.x)) * space.width, y: min(1, max(0, point.y)) * space.height), width(name) + 12)
    }
    let inside = CGRect(x: 2, y: 2, width: space.width - 4, height: space.height - 4)
    let line = playhead.map { [CGRect(x: $0 * space.width - 3, y: 0, width: 6, height: space.height)] } ?? []
    let boxes = places.place(named, height: 18, gap: 5 + 6 * Self.grown(style), in: inside, clear: clear + line)
    return named.compactMap { one in boxes[one.id].map { (names[one.id] ?? "", $0) } }
  }

  /// All that is drawn of the points at a time, in a space of this size, the lowest first. `playhead` is
  /// where a score is read, 0 to 1 across.
  public mutating func marks(_ points: [ScanPoint], in space: CGSize, at time: Double, _ style: PointStyle, playhead: Double? = nil) -> [Mark] {
    guard style.points, !points.isEmpty || playhead != nil else { past = []; return [] }
    // A path may leave the picture; its points then wait at the edge, where the engine reads them.
    let at = points.map { CGPoint(x: min(1, max(0, $0.x)) * space.width, y: min(1, max(0, $0.y)) * space.height) }
    let palette = style.palette.isEmpty ? [.white] : style.palette
    let colours = points.enumerated().map { style.isAuto ? ($1.under?.opposite ?? .white) : palette[$0 % palette.count] }
    let grown = Self.grown(style), beats = !style.calm
    var marks = points.flatMap { Self.loop($0.loop, in: space) }

    if beats {
      past.removeAll { time - $0.at > Self.kept || time < $0.at }
      for one in past {
        let alpha = 0.5 * exp(-(time - one.at) / Self.fade)
        for dots in one.dots { marks.append(Mark(shape: .dots(dots.places, radius: 4 * grown), colour: dots.colour, alpha: alpha)) }
      }
      if past.last.map({ time - $0.at >= Self.apart }) ?? true {
        var dots: [(colour: RGB, places: [CGPoint])] = []
        for i in points.indices where points[i].hertz != nil {
          if let same = dots.firstIndex(where: { $0.colour == colours[i] }) { dots[same].places.append(at[i]) } else { dots.append((colours[i], [at[i]])) }
        }
        past.append((time, dots))
      }
    } else { past = [] }

    // Light on dark, to be seen on any picture. It takes the place of the line through the points, which all stand on it.
    if let playhead {
      let ends = [0, space.height].map { CGPoint(x: playhead * space.width, y: $0) }
      marks += [Mark(shape: .line(ends, width: 4), colour: .black, alpha: 0.35), Mark(shape: .line(ends, width: 2), colour: .white, alpha: 0.9)]
    }

    // The line three times, a little apart, in the first three colours.
    if style.lines, playhead == nil, at.count > 1 {
      let three = style.isAuto ? colours : palette
      for (nth, aside) in [-3.0, 0, 3].enumerated() {
        marks.append(Mark(shape: .line(at.map { CGPoint(x: $0.x + aside, y: $0.y) }, width: 2), colour: three[nth % three.count], alpha: 0.5))
      }
    }

    for (i, point) in points.enumerated() {
      guard point.hertz != nil else {
        marks.append(Mark(shape: .ring(at[i], radius: 4 * grown, width: 1.5), colour: .white, alpha: 0.55))
        continue
      }
      let beat = beats ? 1 + 0.2 * sin(time * 5 + Double(i)) : 1
      marks.append(Mark(shape: .glow(at[i], radius: 28 * grown * beat), colour: colours[i], alpha: 0.85))
      if beats {
        // A hand that turns, as long as it beats.
        let angle = time / 0.3 + Double(i) * 2 * .pi / Double(points.count), long = (20 + 8 * sin(time * 10 + Double(i))) * grown
        marks.append(Mark(shape: .line([at[i], CGPoint(x: at[i].x + cos(angle) * long, y: at[i].y + sin(angle) * long)], width: 1.5), colour: colours[i], alpha: 0.7))
      }
      marks.append(Mark(shape: .dots([at[i]], radius: 6 * grown), colour: .white, alpha: 1))
      marks.append(Mark(shape: .ring(at[i], radius: 6 * grown, width: 1), colour: .black, alpha: 0.35))
    }
    return marks
  }

  /// The loop of a point in landscape mode: a light line on a dark one, to be seen on any picture.
  /// Where a path jumps, as a line that starts again at the left does, the loop has a gap.
  private static func loop(_ loop: [SIMD2<Double>], in space: CGSize) -> [Mark] {
    guard var before = loop.last else { return [] }
    func place(_ p: SIMD2<Double>) -> CGPoint { CGPoint(x: p.x * space.width, y: p.y * space.height) }
    var lines = [[place(before)]]
    for next in loop {
      if max(abs(next.x - before.x), abs(next.y - before.y)) > 0.2 { lines.append([]) }
      lines[lines.count - 1].append(place(next))
      before = next
    }
    return [(RGB.black, 0.28, 3.5), (.white, 0.75, 1.25)].flatMap { colour, alpha, width in
      lines.filter { $0.count > 1 }.map { Mark(shape: .line($0, width: width), colour: colour, alpha: alpha) }
    }
  }
}
