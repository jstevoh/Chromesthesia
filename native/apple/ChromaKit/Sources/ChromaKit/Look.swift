import Foundation

/// A colour of the screen, red, green and blue from 0 to 1.
public struct RGB: Hashable, Sendable {
  public var red, green, blue: Double
  public init(_ red: Double, _ green: Double, _ blue: Double) { self.red = red; self.green = green; self.blue = blue }
  public static let white = RGB(1, 1, 1), black = RGB(0, 0, 0)

  /// "#ff9966", as the web's patches write it.
  public init?(hex: String) {
    let letters = hex.utf8.dropFirst()
    guard hex.utf8.first == UInt8(ascii: "#"), letters.count == 6, letters.allSatisfy({ Character(UnicodeScalar($0)).isHexDigit }), let all = Int(hex.dropFirst(), radix: 16) else { return nil }
    self.init(Double(all >> 16) / 255, Double(all >> 8 & 255) / 255, Double(all & 255) / 255)
  }
  public var hex: String {
    "#" + [red, green, blue].map { String(format: "%02x", Int((min(1, max(0, $0)) * 255).rounded())) }.joined()
  }
  /// The colour that is farthest from it, which stands out on it.
  public var opposite: RGB { RGB(1 - red, 1 - green, 1 - blue) }
}

/// How the picture is shown, while the points read it as it is (src/lib/backgroundFilters.ts).
/// Its steps are taken in the order they stand here, on the screen and in a film.
public struct PictureFilter: Decodable, Identifiable, Hashable, Sendable {
  public let id, name: String
  /// Degrees round the colour circle.
  public let hue: Double
  /// From the middle grey, light from black, saturation from grey: 1 leaves each as it is.
  public let contrast, light, saturation: Double
  /// What red, green and blue are multiplied by.
  public let tint: [Double]
  /// The spread of the bell curve in points of the screen, as in CSS.
  public let blur: Double

  /// All of it but the blur, for one colour: a row of three numbers for each of the red, green and
  /// blue to come, and what is then added to each. CSS's own (Filter Effects, 13).
  public var colours: (rows: [[Double]], add: [Double]) {
    let c = cos(hue * .pi / 180), s = sin(hue * .pi / 180), grey = [0.213, 0.715, 0.072]
    let turned = [
      [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928],
      [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283],
      [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072],
    ]
    let bright = contrast * light, more = (0.5 - 0.5 * contrast) * light
    let rows = (0..<3).map { to in
      (0..<3).map { from in
        let greyed = (0..<3).reduce(0) { $0 + grey[$1] * turned[$1][from] }
        return tint[to] * bright * (greyed * (1 - saturation) + turned[to][from] * saturation)
      }
    }
    return (rows, tint.map { $0 * more })
  }
  /// A colour of the picture as it is shown.
  public func shown(_ colour: RGB) -> RGB {
    let (rows, add) = colours, from = [colour.red, colour.green, colour.blue]
    let to = (0..<3).map { row in min(1, max(0, (0..<3).reduce(add[row]) { $0 + rows[row][$1] * from[$1] })) }
    return RGB(to[0], to[1], to[2])
  }
}

/// The part of a patch that is seen: the points' colours and the picture's filter.
public struct Look: Equatable, Sendable {
  /// The colours of the points, one after the other, and of the line through them. One to eight.
  public var palette: [RGB]
  /// A palette of the list has a name; one that came with a picture or has drifted has none.
  public var paletteName = ""
  /// Each point has the opposite of the colour under it instead.
  public var isAuto = false
  public var filter = PictureFilter.plain
  /// The colours, and now and then the filter, change by themselves while it plays.
  public var drifts = false
  /// How fast, 0 to 1.
  public var drift = 0.3

  public struct Palette: Identifiable, Hashable, Sendable {
    public let name: String
    public let colours: [RGB]
    public var id: String { name }
  }

  public init(palette: [RGB] = Self.offered.start) { self.palette = palette }

  public mutating func choose(_ next: Palette) {
    palette = next.colours
    paletteName = next.name
    isAuto = false
  }
  /// The colours that go with one of our pictures or videos.
  public mutating func suit(_ colours: [RGB]) {
    palette = colours
    paletteName = ""
  }

  // MARK: Drifting

  public static let driftSeconds = 3.0
  /// One step, as on the web (App.tsx, "Visuals Evolution Effect").
  public mutating func driftOn(by chance: inout some RandomNumberGenerator) {
    if !isAuto {
      let far = 5 * drift / 255
      func moved(_ value: Double) -> Double { min(1, max(0, value + .random(in: -far...far, using: &chance))) }
      palette = palette.map { RGB(moved($0.red), moved($0.green), moved($0.blue)) }
      paletteName = ""
    }
    if Double.random(in: 0..<1, using: &chance) < 0.1 * drift, let next = PictureFilter.all.randomElement(using: &chance) { filter = next }
  }

  // MARK: In a patch

  /// A patch's look. nil when it says nothing of one, as the shipped ones don't: they are sounds.
  public init?(fields: [String: Any]) {
    let said = fields.filter { Self.keys.contains($0.key) && Self.canRead($0.key, $0.value) }
    guard !said.isEmpty else { return nil }
    self.init()
    if let colours = said["visualPalette"] as? [String] { palette = colours.compactMap(RGB.init(hex:)) }
    paletteName = said["visualPaletteName"] as? String ?? ""
    isAuto = said["visualColorMode"] as? String == "auto"
    filter = PictureFilter.all.first { $0.id == said["visualBackgroundFilter"] as? String } ?? .plain
    drifts = said["isVisualsEvolving"] as? Bool ?? false
    drift = (said["visualsEvolutionAmount"] as? NSNumber).map { min(1, max(0, $0.doubleValue)) } ?? drift
  }
  /// The same as the web writes it.
  public var fields: [String: Any] {
    ["visualPalette": palette.map(\.hex), "visualPaletteName": paletteName, "visualColorMode": isAuto ? "auto" : "preset", "visualBackgroundFilter": filter.id,
     "isVisualsEvolving": drifts, "visualsEvolutionAmount": drift]
  }

  static let keys: Set<String> = ["visualColorMode", "visualPalette", "visualPaletteName", "visualBackgroundFilter", "isVisualsEvolving", "visualsEvolutionAmount", "isEvolutionLinked"]
  /// Whether a setting of the look makes sense, as src/patch/patchFormat.ts asks it.
  static func canRead(_ key: String, _ value: Any) -> Bool {
    switch key {
    case "visualColorMode": ["preset", "auto"].contains(value as? String)
    case "visualPalette": (value as? [Any]).map { (1...8).contains($0.count) && $0.allSatisfy { ($0 as? String).flatMap(RGB.init(hex:)) != nil } } ?? false
    case "visualPaletteName": (value as? String).map { $0.utf16.count <= 80 } ?? false
    case "visualBackgroundFilter": PictureFilter.all.contains { $0.id == value as? String }
    case "visualsEvolutionAmount": (value as? NSNumber).map { !$0.isSwitch } ?? false
    default: (value as? NSNumber)?.isSwitch ?? false
    }
  }

  // MARK: What there is to choose from

  /// Made from the web's source by scripts/native/resources.mjs.
  private struct File: Decodable {
    struct Named: Decodable { let name: String, colours: [String] }
    let start: [String], palettes: [Named], demos: [Named], filters: [PictureFilter]
    static let web: File = {
      guard let url = Bundle.module.url(forResource: "look", withExtension: "json"), let data = try? Data(contentsOf: url), let file = try? JSONDecoder().decode(File.self, from: data), !file.filters.isEmpty
      else { preconditionFailure("the app is missing look.json") }
      return file
    }()
  }
  static let filters = File.web.filters
  public static let offered: (start: [RGB], palettes: [Palette], pictures: [String: [RGB]]) = {
    let web = File.web
    func read(_ colours: [String]) -> [RGB] { colours.compactMap(RGB.init(hex:)) }
    return (read(web.start), web.palettes.map { Palette(name: $0.name, colours: read($0.colours)) }, Dictionary(uniqueKeysWithValues: web.demos.map { ($0.name, read($0.colours)) }))
  }()
}

extension PictureFilter {
  public static var all: [PictureFilter] { Look.filters }
  /// The picture as it is.
  public static var plain: PictureFilter { all[0] }
}
