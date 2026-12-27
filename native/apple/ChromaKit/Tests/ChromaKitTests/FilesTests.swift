import Foundation
import Testing
@testable import ChromaKit

/// What the web app makes of the same files and links (scripts/native-files-check.mjs).
private struct Web: @unchecked Sendable {
  let links: [String: String], first: String, refused: [String: [String]], refusedLinks: [String: [String]], cutDown: [String: [String: Any]], names: [String: [String]]

  static let says: Web = {
    var root = URL(filePath: #filePath)
    for _ in 0..<6 { root.deleteLastPathComponent() }
    let all = try! JSONSerialization.jsonObject(with: Data(contentsOf: root.appending(path: "scripts/fixtures/native-files.json"))) as! [String: Any]
    return Web(
      links: all["links"] as! [String: String], first: all["first"] as! String, refused: all["refused"] as! [String: [String]],
      refusedLinks: all["refusedLinks"] as! [String: [String]], cutDown: all["cutDown"] as! [String: [String: Any]], names: all["names"] as! [String: [String]])
  }()
}

private func same(_ a: [String: Any], _ b: [String: Any]) -> Bool { NSDictionary(dictionary: a).isEqual(to: b) }
/// Every number and path of the engine, as text, to compare two patches by what they play.
private func played(_ patch: Patch) -> [String] {
  let engine = Engine(sampleRate: 48000)
  engine.load(patch)
  return Parameter.all.flatMap { p in (0..<p.count).map { "\(p.key) \($0) \(engine[p, $0])" } } + [patch.formula(.x), patch.formula(.y)]
}
/// The values in a link, as the web would read them.
private func contents(_ link: String) throws -> NSArray {
  let letters = try #require(link.components(separatedBy: "#patch=1.").last).dropLast().replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
  let packed = try #require(Data(base64Encoded: letters + String(repeating: "=", count: (4 - letters.count % 4) % 4)))
  let json = try #require(PatchFile.unpacked(packed))
  return try #require(try JSONSerialization.jsonObject(with: json) as? NSArray)
}

@Test func opensTheWebsLinks() throws {
  let web = Web.says
  #expect(web.links.count == Patch.web.count)
  for patch in Patch.web {
    let file = try PatchFile(link: #require(web.links[patch.name]))
    #expect(file.name == patch.name && file.leftOut == 0)
    // As on the web: "no preset chosen" is null in a link, whether the patch said so or not.
    let none = Dictionary(uniqueKeysWithValues: PatchFormat.web.nullable.map { ($0, NSNull() as Any) })
    #expect(same(file.fields, none.merging(patch.fields) { $1 }), "\(patch.name) is another patch after its link")
  }
  // The first link ever sent, with every control moved, inside a message.
  let first = try PatchFile(link: "Listen to this! https://chromesthesia.web.app/\(web.first) \nIt is good")
  #expect(first.leftOut == 0 && first.fields.count > 90, "\(first.leftOut) left out of \(first.fields.count)")
}

@Test func makesTheWebsLinks() throws {
  var longest = 0
  for patch in Patch.web {
    let link = try #require(PatchFile(patch).link()).absoluteString
    longest = max(longest, link.count)
    #expect(link.hasPrefix("https://chromesthesia.web.app/#patch=1."))
    let web = try contents(#require(Web.says.links[patch.name])), ours = try contents(link)
    #expect(ours.isEqual(web), "\(patch.name)'s link holds something else")
  }
  print("the longest link of a shipped patch has \(longest) letters")
  #expect(longest < 1900, "a chat message holds 2,000")
}

@Test func refusesWhatTheWebRefuses() {
  func why(_ open: () throws(PatchFile.Problem) -> PatchFile) -> String { do { _ = try open(); return "opened" } catch { return "\(error)" } }
  for (what, given) in Web.says.refused { #expect(why { () throws(PatchFile.Problem) in try PatchFile(data: Data(given[1].utf8)) } == given[0], "\(what)") }
  for (what, given) in Web.says.refusedLinks { #expect(why { () throws(PatchFile.Problem) in try PatchFile(link: given[1]) } == given[0], "\(what)") }
  #expect(why { () throws(PatchFile.Problem) in try PatchFile(data: Data(count: PatchFile.mostBytes + 1)) } == "tooBig")
  #expect(why { () throws(PatchFile.Problem) in try PatchFile(link: "https://example.com/") } == "noLink")
  #expect(why { () throws(PatchFile.Problem) in try PatchFile(data: Data((String(repeating: "[", count: 100_000) + String(repeating: "]", count: 100_000)).utf8)) } == "notAPatch")
}

@Test func leavesOutWhatTheWebLeavesOut() throws {
  for (what, given) in Web.says.cutDown {
    let file = try PatchFile(data: Data(#require(given["text"] as? String).utf8)), web = try #require(given["patch"] as? [String: Any])
    #expect(Set(file.fields.keys) == Set(web.keys), "\(what)")
    #expect(file.leftOut == given["leftOut"] as? Int, "\(what)")
    #expect(played(file.patch) == played(Patch(name: "web", fields: web)), "\(what) plays something else")
  }
}

@Test func namesFilesAsTheWebDoes() {
  for (given, web) in Web.says.names {
    #expect(PatchFile.clean(given) == web[0], "\(given)")
    if !web[0].isEmpty { #expect(PatchFile(Patch(name: given, fields: [:])).fileName == web[1], "\(given)") }
  }
}

@Test func aFileComesBackWhole() throws {
  let picture = Data([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]), patch = try #require(Patch.shipped.first { $0.name == "Wind Harp" })
  let back = try PatchFile(data: PatchFile(patch, picture: picture).data())
  #expect(same(back.fields, patch.fields) && back.name == "Wind Harp" && back.picture == picture && back.leftOut == 0)
  let elsewhere = Data(#"{"app":"chromesthesia","version":1,"name":"x","data":{"bpm":90},"picture":"https://example.com/spy.jpg"}"#.utf8)
  #expect(try PatchFile(data: elsewhere).picture == nil)
}

/// Not every effect has five sliders.
private func isThere(_ p: Parameter, _ nth: Int, in engine: Engine) -> Bool {
  p.effect.map { p.slider(nth, of: Int(engine[$0])) != nil } ?? true
}

/// A patch made from a shipped one stays at its level, and one made from none is at the web's.
@Test func aSavedPatchKeepsItsLevel() throws {
  let engine = Engine(sampleRate: 48000), echo = try #require(Patch.shipped.first { $0.name == "Deep Sea Echo" })
  func trim(_ patch: Patch) -> Double {
    engine.load(patch)
    return engine[.named("scannerTrim")]
  }
  #expect(trim(echo) == 9)
  let sent = PatchFile(engine.sound(of: echo))
  let link = try #require(sent.link()).absoluteString
  #expect(try trim(PatchFile(data: sent.data()).patch) == 9)
  #expect(try trim(PatchFile(link: link).patch) == 9)
  #expect(trim(Patch(name: "Mine", fields: ["patchName": NSNull()])) == 12.5)
  for name in ["Color Wheel", "Colour Wheel"] { #expect(trim(Patch(name: "Mine", fields: ["patchName": name])) == -2, "\(name), as it was called before") }

  func droneTrim(_ fields: [String: Any]) -> Double {
    engine.load(Patch(name: "Mine", fields: fields))
    return engine[.named("droneTrim")]
  }
  #expect(droneTrim(["dronePreset": "Crystal Caves", "dronePatch": NSNull()]) == 11.5)
  #expect(droneTrim(["dronePreset": NSNull(), "dronePatch": "Deep Space Drone"]) == 2)
  #expect(droneTrim(["dronePreset": "Deep Space Drone"]) == 0 && droneTrim([:]) == 0)
}

/// Gives every number another value, a different one for each voice where there are enough. Returns how many moved.
private func moveEveryControl(of engine: Engine, rack: Bool) -> Int {
  var moved = 0
  for p in Parameter.all where !Engine.unsavedKeys.contains(p.key) && (rack || !p.key.hasPrefix("rack.")) {
    for voice in 0..<p.count where isThere(p, voice, in: engine) {
      let whole = !p.choices.isEmpty || p.key == "rootNoteIndex" || PatchFormat.web.switches.contains(p.key), was = engine[p, voice], span = p.range.upperBound - p.range.lowerBound
      var next = whole ? was + 1 : p.range.lowerBound + span * (0.31 + 0.02 * Double(voice))
      if next > p.range.upperBound { next = p.key == "rack.model" ? 1 : p.range.lowerBound }
      engine[p, voice] = next
      if engine[p, voice] != was { moved += 1 }
    }
  }
  return moved
}

/// Every number the engine has, moved, then saved and opened: nothing may be forgotten.
@Test func everyControlIsSaved() throws {
  for start in ["First Light", "Wind Harp"] {
    let patch = try #require(Patch.shipped.first { $0.name == start }), engine = Engine(sampleRate: 48000)
    engine.load(patch)
    #expect(!engine.isMoved(from: patch), "nothing has moved in \(start)")
    #expect(same(engine.sound(of: patch).fields.filter { patch.fields[$0.key] != nil }, patch.fields), "\(start) is written as it came")
    let moved = moveEveryControl(of: engine, rack: start == "Wind Harp")
    #expect(engine.isMoved(from: patch))
    let sent = PatchFile(engine.sound(of: patch))
    for (how, file) in [("file", try PatchFile(data: sent.data())), ("link", try PatchFile(link: #require(sent.link()).absoluteString))] {
      let other = Engine(sampleRate: 48000)
      other.load(file.patch)
      let lost = Parameter.all.filter { p in !Engine.unsavedKeys.contains(p.key) && (0..<p.count).contains { isThere(p, $0, in: engine) && abs(other[p, $0] - engine[p, $0]) > abs(engine[p, $0]) * 1e-5 } }.map(\.key)
      #expect(lost.isEmpty && file.leftOut == 0, "\(start) by \(how) lost \(lost)")
    }
    print("\(start): \(moved) of the engine's numbers moved, saved and opened the same")
  }
}

/// A sequence made here is one the web can read: it takes no voice without a name, and a step is
/// true or false.
@Test func writesASequenceAsTheWebDoes() throws {
  let engine = Engine(sampleRate: 48000), plain = Patch(name: "Plain", fields: [:])
  engine.load(plain)
  engine[.named("droneSequencerVoices.steps"), 2 * Parameter.steps + 5] = 1
  let fields = engine.sound(of: plain).fields
  let voices = try #require(fields["droneSequencerVoices"] as? [[String: Any]])
  let parts = Set(PatchFormat.web.nested["droneSequencerVoices"] ?? [])
  #expect(voices.count == 4)
  for voice in voices { #expect(Set(voice.keys) == parts) }
  #expect(voices.compactMap { $0["name"] as? String } == ["Lead", "Bass", "Pad", "Perc"], "the web's own names")
  let steps = try #require(voices[2]["steps"] as? [Any])
  #expect(steps.count == 16 && steps[5] as? Bool == true && steps[4] as? Bool == false)
  for step in steps { #expect((step as? NSNumber)?.isSwitch == true, "a step is a switch, not a number") }
}

/// The number of points: any from 1 to 32, as a plain number, with a switch for each under 16.
@Test func keepsAnyNumberOfPoints() throws {
  let engine = Engine(sampleRate: 48000), start = try #require(Patch.shipped.first)
  for count in [1, 7, 16, 24, 32] {
    engine.load(start)
    engine[.named("voiceCount")] = Double(count)
    engine[.named("fewVoicesOn"), 9] = 0
    let file = try PatchFile(data: PatchFile(engine.sound(of: start)).data())
    #expect(file.patch.fields["voiceCount"] as? Int == count && file.leftOut == 0)
    let other = Engine(sampleRate: 48000)
    other.load(file.patch)
    #expect(other[.named("voiceCount")] == Double(count) && other[.named("fewVoicesOn"), 9] == 0 && other[.named("fewVoicesOn"), 10] == 1)
  }
  // From the web, when 8 switches were the most and before there was a choice at all.
  engine.load(Patch(name: "x", fields: ["voiceCount": 8, "fewVoicesOn": [true, false, true, true, true, true, true, false]]))
  #expect(engine[.named("voiceCount")] == 8 && (0..<15).filter { engine[.named("fewVoicesOn"), $0] == 0 } == [1, 7])
  engine.load(Patch(name: "x", fields: ["bpm": 90]))
  #expect(engine[.named("voiceCount")] == 16)
  // As many points as were asked for are on the picture, all in different places.
  engine.setPicture(try #require(Pixels(quarters(blueGreen: 0.5), filling: 2)))
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 4800), right = left
  for count in [1, 5, 16, 32] {
    engine[.named("voiceCount")] = Double(count)
    engine.render(left: &left, right: &right, frames: 4800)
    #expect(engine.points().count == count && Set(engine.points().map(\.y)).count == count, "\(count) points")
  }
}

/// Each shipped drone is one the engine can read, and comes back from a file as it was.
@Test func opensEveryDrone() throws {
  #expect(Drone.shipped.count == 33 && Drone.shipped.filter { $0.kind == .preset }.count == 19)
  let engine = Engine(sampleRate: 48000)
  for drone in Drone.shipped {
    let patch = Patch(name: drone.name, fields: drone.fields.merging(["isDroneEnabled": true]) { $1 })
    #expect(try PatchFile(data: PatchFile(patch).data()).leftOut == 0, "\(drone.name) is not read whole")
    engine.load(patch)
    #expect(engine[.named("isDroneEnabled")] == 1 && !engine.isMoved(from: patch), "\(drone.name)")
    #expect(played(engine.sound(of: patch)) == played(patch), "\(drone.name) is saved as another")
  }
}

@Test func aPatchWithoutAPathTakesTheWebsNotTheLastOnes() {
  #expect(played(Patch(name: "x", fields: ["bpm": 90])).suffix(2) == ["(t * 500) % w", "(i / n) * h"])
}

@Test func standsUnderTheWebsHeadings() {
  let groups = Patch.grouped(Patch.shipped)
  #expect(groups.flatMap(\.patches).count == Patch.shipped.count)
  #expect(groups.map(\.group) == ["Start here", "Landscape patches, only in the app", "Score patches, only in the app", "Color patches, only in the app", "Motion and texture patches, only in the app", "Rack patches, Fold", "Rack patches, Ladder", "Rack patches, String", "Rack patches, Bell", "Classic patches, free-flowing", "Classic patches, in steps"])
  #expect(Patch.shipped.filter { $0.matches("harp rack") }.map(\.name) == ["Wind Harp", "Storm of Harps"])
  #expect(Patch.shipped.allSatisfy { $0.matches("  ") } && !Patch.shipped.contains { $0.matches("zzz") })
}

/// The sounds made to be heard first stand above everything, in the order they are written in, and Next goes
/// through them in the order of the browser.
@Test func theShowpiecesStandFirst() {
  let some = [Patch(name: "Plain", fields: [:]), Patch(name: "Second", isShowpiece: true, fields: ["soundMode": "score"]), Patch(name: "First", isShowpiece: true, fields: [:])]
  let groups = Patch.grouped(some)
  #expect(groups.first?.group == "Start here" && groups.first?.patches.map(\.name) == ["Second", "First"])
  #expect(groups.count == 2 && groups.last?.patches.map(\.name) == ["Plain"])
  #expect(Patch.inOrder.count == Patch.shipped.count && Set(Patch.inOrder.map(\.id)).count == Patch.shipped.count)
  #expect(Patch.inOrder.prefix(Patch.shipped.filter(\.isShowpiece).count).allSatisfy { $0.isShowpiece })
}

/// The app opens on the sound it was left on: every number, whichever patch and drone, the volume
/// too, and it still knows whether something was changed since the patch was loaded. Apple's JSON
/// reads 0.07, as it writes it, back as 0.07000000000000001, so a part in a million million is the same.
@Test func opensOnTheSoundItWasLeftOn() throws {
  /// The numbers that two engines don't have in common.
  func apart(_ a: Engine, _ b: Engine) -> [String] {
    Parameter.all.filter { p in (0..<p.count).contains { isThere(p, $0, in: a) && abs(a[p, $0] - b[p, $0]) > abs(a[p, $0]) * 1e-12 } }.map(\.key)
  }
  var took: [Double] = [], moved = 0
  for (nth, patch) in Patch.shipped.enumerated() {
    let engine = Engine(sampleRate: 48000), drone = Drone.shipped[nth % Drone.shipped.count]
    engine.load(patch)
    engine.play(drone, after: nil)
    engine[.named("volume")] = 0.31
    if nth % 10 == 0 { moved += moveEveryControl(of: engine, rack: patch.fields["rack"] is [String: Any]) }
    let sound = Patch(id: patch.id, name: patch.name, trim: patch.trim, fields: engine.sound(of: patch).named(after: drone).fields.merging(["formulaX": "w * 0.25"]) { $1 })
    let data = try LastSound(patch: patch, sound: sound, device: engine.device).data()

    let began = Date(), last = try #require(LastSound(data: data))
    took.append(Date().timeIntervalSince(began) * 1000)
    let next = Engine(sampleRate: 48000)
    next.device = last.device
    next.load(last.sound)
    let lost = apart(engine, next)
    #expect(lost.isEmpty, "\(patch.name) lost \(lost)")
    #expect(last.sound.drone == drone && last.sound.formula(.x) == "w * 0.25" && last.sound.formula(.y) == patch.formula(.y))
    #expect(last.patch.id == patch.id && last.patch.name == patch.name && last.patch.about == patch.about)
    #expect(next.isMoved(from: last.patch))

    // Left without a change, it opens without one.
    engine.load(patch)
    let still = try #require(LastSound(data: LastSound(patch: patch, sound: engine.sound(of: patch), device: engine.device).data()))
    next.load(still.sound)
    #expect(!next.isMoved(from: still.patch), "\(patch.name) says that it was changed")
    next.load(still.patch)
    #expect(apart(engine, next).isEmpty && Set(still.patch.fields.keys) == Set(patch.fields.keys), "\(patch.name) is another patch")
  }
  print("\(Patch.shipped.count) patches left and opened again, \(moved) numbers moved in every tenth; reading one took \(Int(took.sorted()[took.count / 2])) ms, \(Int(took.max() ?? 0)) at most")

  // A patch of the person's own, and files that another version or a full disk left.
  let mine = Patch(id: "a-1", name: "Mine", fields: Patch.shipped[3].fields), kept = try LastSound(patch: mine, sound: mine, device: [:]).data()
  let back = try #require(LastSound(data: kept))
  #expect(back.patch.id == "a-1" && back.patch.name == "Mine" && back.device.isEmpty)
  #expect(LastSound(data: Data()) == nil && LastSound(data: kept.dropLast(9)) == nil && LastSound(data: Data(#"{"id":"x","sound":{}}"#.utf8)) == nil)
  let odd = Data(#"{"id":"x","sound":{"app":"chromesthesia","version":1,"name":"x","data":{"bpm":90,"scaleName":7}},"device":{"volume":"loud"}}"#.utf8)
  let some = try #require(LastSound(data: odd))
  #expect(some.sound.fields.count == 1 && some.patch.fields["bpm"] as? Int == 90 && some.device.isEmpty, "what makes sense is kept")
}

/// The look is part of the sound the app was left on, though a shipped patch has none.
@Test func opensInTheLookItWasLeftIn() throws {
  let patch = try #require(Patch.shipped.first), engine = Engine(sampleRate: 48000)
  engine.load(patch)
  var look = Look()
  look.choose(Look.offered.palettes[2])
  look.filter = try #require(PictureFilter.all.last)
  let sound = Patch(id: patch.id, name: patch.name, trim: patch.trim, fields: engine.sound(of: patch).fields.merging(look.fields) { $1 })
  let last = try #require(LastSound(data: LastSound(patch: patch, sound: sound, device: [:]).data()))
  #expect(Look(fields: last.sound.fields) == look && Look(fields: last.patch.fields) == nil)
}
