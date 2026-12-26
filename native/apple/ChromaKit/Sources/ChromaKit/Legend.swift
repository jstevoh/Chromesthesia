import Foundation

/// What the sound means, in a few words and a colour circle, after the web's src/legend/noteLegend.ts.
public struct Legend: Equatable, Sendable {
  public enum Kind: String, Sendable {
    /// The colour picks the note.
    case wheel
    /// More of the trait is higher.
    case ramp
    /// Nothing bends the pitch.
    case still
  }
  /// A stretch of the colour circle that plays one note, from C as 0. In turns, and `from` may be below 0.
  public struct Arc: Equatable, Sendable {
    public let note: Int
    public let from, to: Double
    public var name: String { Note.names[note] }
  }

  public let kind: Kind
  /// What of the picture sets the pitch: "hue", "brightness", "x" and so on.
  public let trait: String
  public let pitch: String
  public fileprivate(set) var loud: String

  /// Voices can be mapped one by one: the trait that most of them use speaks. `first` is said before the pitch.
  init(frequency: [String], amplitude: [String], enabled: [Bool], pitchMode: String, semis: Double, freqMod: Double, freqRange: Double, wheel: String, first: String = "") {
    let on = enabled.contains(true) ? enabled : enabled.map { _ in true }
    func mostUsed(_ traits: [String]) -> String {
      let used = zip(traits, on).filter(\.1).map(\.0)
      var best = used.first ?? "hue"
      for trait in used where used.count(where: { $0 == trait }) > used.count(where: { $0 == best }) { best = trait }
      return best
    }
    let web = Self.web
    trait = mostUsed(frequency)
    loud = Self.says(mostUsed(amplitude), "louder", web.louder)
    let reach = pitchMode == "octaves" ? semis : pitchMode == "linear" ? freqMod : freqRange
    if trait == "hue" && pitchMode != "linear" {
      kind = .wheel
      pitch = web.wheels[wheel] ?? ""
    } else if reach == 0 {
      kind = .still
      pitch = web.still
    } else {
      kind = .ramp
      pitch = first + Self.says(trait, "higher", web.higher)
    }
  }

  /// In the web's words, or in ours for the traits that only the app has.
  private static func says(_ trait: String, _ more: String, _ web: [String: String]) -> String { web[trait] ?? own[trait].map { "\($0) is \(more)" } ?? "" }
  private static let own = ["edges": "A sharper edge", "texture": "Rougher", "size": "A larger area"]

  // MARK: The colour circle

  /// A scale's steps on a root, as notes from C. nil when nothing snaps the pitch.
  static func scale(_ name: String?, root: Int) -> [Int]? { name.flatMap { web.scales[$0] }?.map { ($0 + root) % 12 }.sorted() }

  /// The notes round the circle. With the even wheel hue 0 is the root and a turn is an octave.
  static func arcs(wheel: String, scale: [Int]?, root: Int) -> [Arc] {
    guard wheel != "even" else {
      let steps = Set((scale ?? Array(0..<12)).map { ($0 - root + 12) % 12 }).sorted()
      return steps.enumerated().map { k, step in
        let before = k > 0 ? steps[k - 1] : steps[steps.count - 1] - 12, after = k < steps.count - 1 ? steps[k + 1] : steps[0] + 12
        return Arc(note: (step + root) % 12, from: Double(before + step) / 24, to: Double(step + after) / 24)
      }
    }
    // Someone's own wheel: asked all the way round.
    let many = 720
    let notes = (0..<many).map { k -> Int in
      let hertz = 440 * pow(2, (pitchClass(wheel, turn: (Double(k) + 0.5) / Double(many)) - 9) / 12)
      let midi = Int((69 + 12 * log2((scale.map { snapped(hertz, to: $0) } ?? hertz) / 440)).rounded())
      return (midi % 12 + 12) % 12
    }
    guard let start = notes.indices.first(where: { notes[$0] != notes[($0 + many - 1) % many] }) else { return [Arc(note: notes[0], from: 0, to: 1)] }
    var arcs: [Arc] = []
    for k in start..<(start + many) {
      let from = arcs.last?.note == notes[k % many] ? arcs.removeLast().from : Double(k) / Double(many)
      arcs.append(Arc(note: notes[k % many], from: from, to: Double(k + 1) / Double(many)))
    }
    return arcs
  }

  /// What a colour plays on a wheel that gives the notes themselves; parts are microtones.
  private static func pitchClass(_ wheel: String, turn: Double) -> Double {
    let degrees = turn * 360
    if wheel == "harbisson" { return (web.harbissonRed + degrees / 30).truncatingRemainder(dividingBy: 12) }
    func gap(_ spot: [Double]) -> Double { abs(((spot[0] - degrees).truncatingRemainder(dividingBy: 360) + 540).truncatingRemainder(dividingBy: 360) - 180) }
    return (wheel == "newton" ? web.newton : web.scriabin).min { gap($0) < gap($1) }?[1] ?? 0
  }
  /// The nearest note of a scale, as quantizeFrequency in src/lib/perceptual.ts.
  private static func snapped(_ hertz: Double, to scale: [Int]) -> Double {
    let midi = 69 + 12 * log2(hertz / 440), octave = (midi / 12).rounded(.down), inOctave = midi - octave * 12
    var best = Double(scale[0]), least = Double.infinity
    for note in scale.flatMap({ [$0 - 12, $0, $0 + 12] }) where abs(inOctave - Double(note)) < least - 1e-6 {
      best = Double(note)
      least = abs(inOctave - best)
    }
    return 440 * pow(2, (octave * 12 + best - 69) / 12)
  }

  /// A colour to paint a hue with, on the circle the points read hue on.
  public static func colour(turn: Double, isEven: Bool) -> RGB {
    guard isEven else {
      // 85 % saturation and 60 % light.
      func part(_ n: Double) -> Double {
        let k = (n + turn * 12).truncatingRemainder(dividingBy: 12)
        return 0.6 - 0.85 * 0.4 * max(-1, min(k - 3, 9 - k, 1))
      }
      return RGB(part(0), part(8), part(4))
    }
    // OKLab, lightness 0.75 and chroma 0.15 (Ottosson 2020).
    let a = 0.15 * cos(turn * 2 * .pi), b = 0.15 * sin(turn * 2 * .pi)
    let l = pow(0.75 + 0.3963377774 * a + 0.2158037573 * b, 3), m = pow(0.75 - 0.1055613458 * a - 0.0638541728 * b, 3), s = pow(0.75 - 0.0894841775 * a - 1.2914855480 * b, 3)
    func shown(_ light: Double) -> Double { min(1, max(0, light <= 0.0031308 ? 12.92 * light : 1.055 * pow(light, 1 / 2.4) - 0.055)) }
    return RGB(shown(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), shown(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), shown(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s))
  }

  // MARK: The web's words

  struct Web: Decodable, Sendable {
    let scales: [String: [Int]], higher, louder, wheels: [String: String], still: String
    let newton, scriabin: [[Double]], harbissonRed: Double
  }
  /// scripts/native/resources.mjs writes it.
  static let web: Web = {
    guard let url = Bundle.module.url(forResource: "legend", withExtension: "json"), let data = try? Data(contentsOf: url), let web = try? JSONDecoder().decode(Web.self, from: data)
    else { return Web(scales: [:], higher: [:], louder: [:], wheels: [:], still: "", newton: [], scriabin: [], harbissonRed: 0) }
    return web
  }()
}

extension Engine {
  private func chosen(_ key: String, _ voice: Int = 0) -> String {
    let parameter = Parameter.named(key), nth = Int(self[parameter, voice])
    return parameter.choices.indices.contains(nth) ? parameter.choices[nth] : ""
  }
  private func isOn(_ key: String, _ voice: Int = 0) -> Bool { self[.named(key), voice] >= 0.5 }

  /// What the sound of the picture means now. `isLive`: it is a video or the camera, in which something can move.
  public func legend(isLive: Bool = false) -> Legend {
    var legend = pictureLegend()
    if isLive && mode != "score" && isOn("playOnMotion") { legend.loud = "What moves plays, and more of it is louder" }
    return legend
  }
  private func pictureLegend() -> Legend {
    // A score's rows: high at the top, and louder where it is brighter, whatever the points are set to.
    if mode == "score" { return Legend(frequency: ["height"], amplitude: ["brightness"], enabled: [true], pitchMode: "linear", semis: 0, freqMod: 1, freqRange: 0, wheel: "") }
    let count = Int(self[.named("voiceCount")]), voices = Array(0..<min(count, 16)) // points past the 16th have the settings of the first 16
    // In Color the hue has the instrument, so the height picks the note where the hue did, always within an octave.
    if mode == "colour" {
      return Legend(
        frequency: voices.map { chosen("voiceMappings.frequency", $0) }.map { $0 == "hue" ? "height" : $0 }, amplitude: voices.map { chosen("voiceMappings.amplitude", $0) },
        enabled: voices.map { isOn(count < 16 ? "fewVoicesOn" : "enabledVoices", $0) }, pitchMode: "linear", semis: 0, freqMod: 1, freqRange: 0, wheel: "", first: "Colour picks the instrument. ")
    }
    return Legend(
      frequency: voices.map { chosen("voiceMappings.frequency", $0) }, amplitude: voices.map { chosen("voiceMappings.amplitude", $0) },
      enabled: voices.map { isOn(count < 16 ? "fewVoicesOn" : "enabledVoices", $0) },
      pitchMode: chosen("pitchMode"), semis: self[.named("pitchModSemis")], freqMod: self[.named("freqMod")], freqRange: self[.named("freqRange")], wheel: chosen("hueWheel"))
  }
  /// The notes round the colour circle, and whether it is the points' own circle or the one of the screen's colours.
  public func colourCircle() -> (arcs: [Legend.Arc], isEven: Bool) {
    let isSnapped = (isOn("isScaleLocked") || isOn("isSequencerEnabled")) && self[.named("quantizeAmount")] > 0
    let root = Int(self[.named("rootNoteIndex")]), wheel = chosen("hueWheel")
    return (Legend.arcs(wheel: wheel, scale: isSnapped ? Legend.scale(chosen("scaleName"), root: root) : nil, root: root), wheel == "even" && chosen("colourMode") == "oklab")
  }
}

/// The notices of other people's work in the apps, which each app must show: native/THIRD-PARTY.md without
/// its first lines, which are for us.
public enum OtherWork {
  public static let text = Bundle.module.url(forResource: "third-party", withExtension: "txt").flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
}

/// Where the notes' names go: beside their points, none over another, off the picture or on something
/// that must stay clear. A name keeps its side while that fits, so it doesn't hop about, and one
/// with no free side is left out.
struct NamePlaces: Sendable {
  private var sides: [Int: Int] = [:] // by point: right, left, above, below

  mutating func place(_ points: [(id: Int, at: CGPoint, width: Double)], height: Double, gap: Double, in space: CGRect, clear: [CGRect]) -> [Int: CGRect] {
    var taken = clear, placed: [Int: CGRect] = [:], next: [Int: Int] = [:]
    for (id, at, width) in points {
      let corners = [
        CGPoint(x: at.x + gap, y: at.y - height / 2), CGPoint(x: at.x - gap - width, y: at.y - height / 2),
        CGPoint(x: at.x - width / 2, y: at.y - gap - height), CGPoint(x: at.x - width / 2, y: at.y + gap),
      ]
      let order = sides[id].map { last in [last] + (0..<4).filter { $0 != last } } ?? Array(0..<4)
      for side in order {
        let box = CGRect(origin: corners[side], size: CGSize(width: width, height: height))
        guard box.minX >= space.minX, box.minY >= space.minY, box.maxX <= space.maxX, box.maxY <= space.maxY, !taken.contains(where: { $0.minX < box.maxX && box.minX < $0.maxX && $0.minY < box.maxY && box.minY < $0.maxY }) else { continue }
        next[id] = side
        placed[id] = box
        taken.append(box)
        break
      }
    }
    sides = next
    return placed
  }
}
