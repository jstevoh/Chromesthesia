import Foundation
import Testing
@testable import ChromaKit

// What Android's kit has to answer as this one does: the look, the points as shapes, where a patch stands in the
// browser, and what a patch, a drone and a sequence do to the engine's numbers. The web has no such functions to ask, so
// the answers are ours. They stand in scripts/fixtures/native-kit.json, which scripts/android-kit-check.mjs asks Android
// for. This test holds the fixture to today's code: whoever changes one of these on purpose writes it anew with
// KIT_ANSWERS=write, and Android's check then says what Android owes. Runs on Linux too.

private typealias Json = [String: Any]
private let file = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../../../scripts/fixtures/native-kit.json").standardizedFileURL

private func list(_ c: RGB) -> [Double] { [c.red, c.green, c.blue] }
private func list(_ p: CGPoint) -> [Double] { [Double(p.x), Double(p.y)] }
private func rgb(_ all: Any?) -> RGB? { (all as? [NSNumber]).map { RGB($0[0].doubleValue, $0[1].doubleValue, $0[2].doubleValue) } }
private func number(_ x: Any?) -> Double? { (x as? NSNumber)?.doubleValue }

// MARK: The answers

private func look(_ q: Json) -> Any {
  switch q["ask"] as! String {
  case "read": return Look(fields: q["fields"] as! Json)?.fields ?? NSNull()
  case "shown": return list(PictureFilter.all.first { $0.id == q["filter"] as? String }!.shown(rgb(q["colour"])!))
  case "offered":
    return ["start": Look.offered.start.map(\.hex), "palettes": Look.offered.palettes.map { [$0.name, $0.colours.map(\.hex)] as [Any] }, "pictures": Look.offered.pictures.mapValues { $0.map(\.hex) },
      "filters": PictureFilter.all.map { [$0.id, $0.name] }] as Json
  case "marks", "names":
    let s = q["style"] as! Json, size = q["space"] as! [NSNumber], space = CGSize(width: size[0].doubleValue, height: size[1].doubleValue)
    var style = PointStyle(Look(palette: (s["palette"] as! [String]).compactMap(RGB.init(hex:))), size: number(s["size"])!), art = PointArt()
    style.isAuto = s["isAuto"] as! Bool
    style.points = s["points"] as! Bool
    style.lines = s["lines"] as! Bool
    style.names = s["names"] as! Bool
    style.calm = s["calm"] as! Bool
    return (q["steps"] as! [Json]).map { step -> Any in
      let points = (step["points"] as! [Json]).map { p in
        ScanPoint(id: Int(number(p["id"])!), x: number(p["x"])!, y: number(p["y"])!, hertz: number(p["hertz"]), under: rgb(p["under"]), loop: (p["loop"] as? [[NSNumber]] ?? []).map { SIMD2($0[0].doubleValue, $0[1].doubleValue) })
      }
      if q["ask"] as! String == "names" {
        let clear = (q["clear"] as! [[NSNumber]]).map { CGRect(x: $0[0].doubleValue, y: $0[1].doubleValue, width: $0[2].doubleValue, height: $0[3].doubleValue) }
        return art.names(points, in: space, clear: clear, style, playhead: number(step["playhead"])) { Double($0.count) * 7 }
          .map { [$0.name, [Double($0.box.minX), Double($0.box.minY), Double($0.box.width), Double($0.box.height)]] as [Any] }
      }
      return art.marks(points, in: space, at: number(step["at"])!, style, playhead: number(step["playhead"])).map { mark -> Json in
        var one: Json = ["colour": list(mark.colour), "alpha": mark.alpha]
        switch mark.shape {
        case .line(let at, let width): one.merge(["shape": "line", "at": at.map(list), "width": width]) { $1 }
        case .dots(let at, let radius): one.merge(["shape": "dots", "at": at.map(list), "radius": radius]) { $1 }
        case .ring(let at, let radius, let width): one.merge(["shape": "ring", "at": [list(at)], "radius": radius, "width": width]) { $1 }
        case .glow(let at, let radius): one.merge(["shape": "glow", "at": [list(at)], "radius": radius]) { $1 }
        }
        return one
      }
    }
  default: return ["error": "unknown"]
  }
}

private func patches(_ q: Json, plain: Engine) throws -> Any {
  switch q["ask"] as! String {
  case "shipped": return Patch.grouped(Patch.shipped).map { group, all in [group, all.map { [$0.name, $0.plays, $0.trim] as [Any] }] as [Any] }
  case "path": return try JSONDecoder().decode(PathMaker.self, from: JSONSerialization.data(withJSONObject: q["maker"]!)).formulas
  case "spelled": return ScanPath.spelled(q["text"] as! String)
  case "search": return Patch.shipped.filter { $0.matches(q["text"] as! String) }.map(\.name)
  case "play":
    // The app's own order: the engine first, then the patch gets the name of what plays.
    let engine = try Engine(sampleRate: 48000)
    var patch = Patch.shipped.first { $0.name == q["patch"] as? String }!
    engine.load(patch)
    var isDroned = false
    for step in q["steps"] as! [Json] {
      if let id = step["drone"] as? String {
        let next = Drone.shipped.first { $0.id == id }!
        engine.play(next, after: isDroned ? patch.drone : nil)
        patch = patch.named(after: next)
        isDroned = true
      } else if let name = step["sequence"] as? String {
        let next = StepSequence.shipped.first { $0.name == name }!
        engine.play(next, after: patch.sequence)
        patch = patch.named(after: next)
      } else if let key = step["set"] as? String { engine[.named(key), Int(number(step["voice"])!)] = number(step["to"])! }
      else if let on = step["isDroneOn"] as? Bool { engine.setDrone(on) }
      else if let name = step["patch"] as? String { patch = Patch.shipped.first { $0.name == name }!.keepingDrone(of: engine.sound(of: patch)); engine.load(patch) }
    }
    var numbers: [String: [Double]] = [:]
    for p in Parameter.all {
      let now = (0..<p.count).map { engine[p, $0] }
      if now != (0..<p.count).map({ plain[p, $0] }) { numbers[p.key] = now }
    }
    let moved = ["numbers": numbers, "drone": patch.drone?.id ?? NSNull() as Any, "sequence": patch.sequence?.name ?? NSNull() as Any, "isMoved": engine.isMoved(from: patch)] as Json
    guard q["saved"] as! Bool else { return moved }
    // Only what differs from the patch as it ships: the rest is in patches.json.
    let came = Patch.shipped.first { $0.id == patch.id }!.fields, sound = engine.sound(of: patch).fields
    let changed = sound.filter { key, value in !same(came[key] ?? "none", value) }
    return moved.merging(["changed": changed]) { $1 }
  default: return ["error": "unknown"]
  }
}

// MARK: The questions

private func questions() -> (look: [Json], patches: [Json]) {
  var state: UInt64 = 51
  func chance() -> Double { // the same on every run (SplitMix64), and short to write
    state &+= 0x9E37_79B9_7F4A_7C15
    var z = state
    z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
    z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
    return Double((z ^ (z >> 31)) % 1000) / 1000
  }
  let whole: Json = ["visualPalette": ["#FF0080", "#00ff80"], "visualPaletteName": "Mine", "visualColorMode": "auto", "visualBackgroundFilter": "high-contrast", "isVisualsEvolving": true, "visualsEvolutionAmount": 0.6]
  var read: [Json] = [[:], whole, ["formulaX": "w"], ["visualPalette": ["red"], "visualBackgroundFilter": "url(#spy)", "visualsEvolutionAmount": 7]]
  for (key, values) in [
    "visualPalette": [["#123456"], [String](repeating: "#abcdef", count: 8), [String](repeating: "#abcdef", count: 9), [String](), ["#12345"], ["#+12345"], ["#１23456"], "#123456"] as [Any],
    "visualPaletteName": ["", String(repeating: "x", count: 80), String(repeating: "x", count: 81), String(repeating: "🎹", count: 40), String(repeating: "🎹", count: 41), 5],
    "visualColorMode": ["preset", "auto", "Auto", true], "visualBackgroundFilter": ["none", "trippy", "dreamy", "lens-flare", "", 1],
    "isVisualsEvolving": [true, false, 1, "true"], "visualsEvolutionAmount": [0, 1, -2, 0.25, true, "0.5"],
  ].sorted(by: { $0.key < $1.key }) { for value in values { read.append([key: value]) } }
  var seen: [Json] = read.map { ["ask": "read", "fields": $0] } + [["ask": "offered"]]
  for filter in PictureFilter.all {
    for colour in [[0, 0, 0], [1, 1, 1], [0.2, 0.5, 0.9]] + (0..<4).map({ _ in [chance(), chance(), chance()] }) { seen.append(["ask": "shown", "filter": filter.id, "colour": colour]) }
  }
  func points(_ count: Int, quiet: Double, wide: Double = 1, loops: Bool = false) -> [Json] {
    (0..<count).map { id in
      var p: Json = ["id": id, "x": (chance() - 0.5) * wide + 0.5, "y": (chance() - 0.5) * wide + 0.5, "hertz": chance() < quiet ? NSNull() as Any : 55 + 1500 * chance()]
      if chance() < 0.7 { p["under"] = [chance(), chance(), chance()] }
      if loops { p["loop"] = (0..<12).map { _ in [chance(), chance()] } }
      return p
    }
  }
  let palettes = [["#ff0000", "#00ff00"], ["#ff9966", "#334455", "#aabbcc", "#010203"], []]
  for nth in 0..<16 {
    func flag(_ bit: Int) -> Bool { (nth >> bit) & 1 == 1 }
    let style: Json = ["palette": palettes[nth % 3], "isAuto": flag(0), "size": [1.0, 2.5, 8, 30][nth % 4], "points": nth != 11, "lines": !flag(1), "names": nth != 13, "calm": flag(2)]
    var at = 10.0
    let steps: [Json] = (0..<7).map { step in
      // The times are those a screen and a film have, with a jump back, a wait past a trail's end, and none at all.
      at += [0, 1.0 / 60, 1.0 / 60, 0.05, 0.4, -3, 0][step]
      return ["at": at, "points": step == 6 && nth == 5 ? [] : points([1, 4, 8, nth == 7 ? 32 : 12][nth % 4], quiet: 0.3, wide: nth == 6 ? 1.6 : 1, loops: nth == 9), "playhead": nth % 5 == 4 ? chance() : NSNull() as Any]
    }
    seen.append(["ask": "marks", "style": style, "space": [390, 700 - nth * 20], "steps": steps])
    seen.append(["ask": "names", "style": style, "space": [390, 700 - nth * 20], "clear": flag(3) ? [[0, 0, 390, 60], [300, 400, 90, 90]] : [], "steps": steps])
  }

  var kept: [Json] = [["ask": "shipped"]]
  for text in ["", "  ", "bell", "BELL rack", "light first", "zzz", "steps\tpad", "color", "landscape string", "a e i"] { kept.append(["ask": "search", "text": text]) }
  let names = Patch.shipped.map(\.name), drones = Drone.shipped.map(\.id), sequences = StepSequence.shipped.map(\.name)
  // What it would save is long, so not every one is asked for it.
  func play(_ patch: String, _ steps: [Json], saved: Bool) { kept.append(["ask": "play", "patch": patch, "steps": steps, "saved": saved]) }
  for (nth, name) in names.enumerated() { play(name, [], saved: nth % 9 == 0) }
  for (nth, drone) in drones.enumerated() { // each after another, so that what the last one brought has to go
    play(names[nth * 7 % names.count], [["drone": drones[(nth + drones.count / 2) % drones.count]], ["drone": drone]], saved: nth % 6 == 0)
  }
  for (nth, name) in sequences.enumerated() {
    let first: [Json] = nth % 3 == 0 ? [] : nth % 3 == 1 ? [["sequence": sequences[(nth + 1) % sequences.count]]] : [["drone": drones[nth * 5 % drones.count]]]
    play(names[nth * 11 % names.count], first + [["sequence": name]], saved: nth % 4 == 0)
  }
  let movable = Parameter.all.filter { $0.key != "scannerTrim" && $0.key != "droneTrim" }
  for nth in 0..<40 {
    var steps: [Json] = [["drone": drones[nth * 3 % drones.count]]]
    for _ in 0..<(1 + nth % 5) {
      let p = movable[Int(chance() * Double(movable.count))], range = p.range
      let to = range.lowerBound + chance() * (range.upperBound - range.lowerBound)
      steps.append(["set": p.key, "voice": Int(chance() * Double(p.count)), "to": p.isStepped ? to.rounded() : to])
    }
    if nth % 4 == 1 { steps.append(["isDroneOn": nth % 8 == 1]) }
    if nth % 4 == 2 { steps.append(["patch": names[nth * 5 % names.count]]) }
    play(names[nth * 13 % names.count], steps, saved: nth % 2 == 0)
  }
  for shape in PathMaker.Shape.allCases {
    for detail in Set([shape.detail?.range.lowerBound ?? 1, shape.detail?.range.upperBound ?? 5, 4, 6]).sorted() {
      for backwards in [false, true] {
        kept.append(["ask": "path", "maker": ["shape": shape.rawValue, "width": chance() * 1.2, "height": chance(), "detail": detail, "spread": chance(), "wobble": backwards ? chance() : 0, "backwards": backwards]])
      }
    }
  }
  for text in ["w/2 + cos(t + i)*w*0.4", "sin(2*pi*t) + PI + π*2 + api", "Math.cos(t) + Math.PI", "atan2(1, t) + atanh(0.5) + sinh(1) + log10(9)", "max(1,min(t, 2))*xcos(3)", ""] { kept.append(["ask": "spelled", "text": text]) }
  return (seen, kept)
}

/// Six digits after the point are enough, and a quarter of the file.
private func short(_ x: Any) -> Any {
  switch x {
  case let all as Json: all.mapValues(short)
  case let all as [Any]: all.map(short)
  case let x as NSNumber where !x.isSwitch: (x.doubleValue * 1e6).rounded() / 1e6
  default: x
  }
}

/// JSON of the same shape with the same numbers, but for what `short` takes off.
private func same(_ a: Any, _ b: Any) -> Bool {
  switch (a, b) {
  case (let a as Json, let b as Json): a.count == b.count && a.allSatisfy { key, value in b[key].map { same(value, $0) } ?? false }
  case (let a as [Any], let b as [Any]): a.count == b.count && zip(a, b).allSatisfy { same($0, $1) }
  case (let a as String, let b as String): a == b
  case (is NSNull, is NSNull): true
  case (let a as NSNumber, let b as NSNumber): a.isSwitch == b.isSwitch && abs(a.doubleValue - b.doubleValue) <= 1.5e-6 * max(1, abs(a.doubleValue))
  default: false
  }
}

@Test func answersAsAndroidIsAsked() throws {
  let asked = questions()
  /// Through JSON once, as they reach Android.
  func read(_ x: Any) throws -> Any { try JSONSerialization.jsonObject(with: JSONSerialization.data(withJSONObject: x, options: [.sortedKeys, .fragmentsAllowed]), options: .fragmentsAllowed) }
  func all(_ those: [Json], _ answer: (Json) throws -> Any) throws -> [Json] { try those.map { let q = try read($0) as! Json; return ["q": q, "a": short(try read(answer(q)))] } }
  let plain = try Engine(sampleRate: 48000)
  plain.load(Patch(name: "", fields: [:]))
  let now: Json = ["look": try all(asked.look, look), "patches": try all(asked.patches) { try patches($0, plain: plain) }]
  if ProcessInfo.processInfo.environment["KIT_ANSWERS"] == "write" {
    try JSONSerialization.data(withJSONObject: now, options: [.sortedKeys, .withoutEscapingSlashes]).write(to: file)
  }
  let kept = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as! Json
  for part in ["look", "patches"] {
    let mine = now[part] as! [Json], theirs = kept[part] as! [Json]
    #expect(mine.count == theirs.count)
    for (nth, (a, b)) in zip(mine, theirs).enumerated() where !same(a, b) {
      Issue.record("\(part) \(nth), \((a["q"] as! Json)["ask"]!): the fixture is not what the app answers. On purpose? Then write it anew with KIT_ANSWERS=write")
      break
    }
  }
}
