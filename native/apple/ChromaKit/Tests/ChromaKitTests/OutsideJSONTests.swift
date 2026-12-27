import Foundation
import Testing
@testable import ChromaKit

// Two things ended the app before 1.0, wherever a patch came in: a number that is read as infinity, and objects
// nested hundreds deep, on any but the main thread. A failure here is the whole test run stopping, for neither can
// be caught. Tried without the fix: every test below stopped with signal 6, and those off the main thread with 10.

private let deep = String(repeating: #"{"a":"#, count: 10_000) + "0" + String(repeating: "}", count: 10_000)
/// What may stand in the place of a setting, and whether the rest of its patch still opens.
private let bad = [("-1e999", true), ("[1,[-1e999]]", true), (#"{"a":-1e999}"#, true), (deep, false)]

private func file(_ setting: String, _ more: String = "") -> Data {
  let another = setting == deep ? "1" : setting // iCloud's copy unpacks to 64,000 letters at most
  return Data(#"{"app":"chromesthesia","version":1,"name":"x",\#(more)"data":{"bpm":90,"glide":\#(setting),"characterParams":\#(another)}}"#.utf8)
}
private func link(_ json: String) throws -> String {
  let letters = try #require(PatchFile.packed(Data(json.utf8))).base64EncodedString()
  return "#patch=1." + letters.replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "") + "z"
}

@Test func aFileOrLinkCannotEndTheApp() throws {
  let order = PatchFormat.web.order, tempo = try #require(order.firstIndex(of: "bpm"))
  for (setting, opens) in bad {
    let words = setting.prefix(12)
    let opened = try? PatchFile(data: file(setting))
    #expect((opened != nil) == opens, "a file with \(words)")
    if let opened {
      #expect(opened.fields.keys.sorted() == ["bpm"] && opened.leftOut == 2, "a file with \(words)")
      #expect(try PatchFile(data: opened.data()).leftOut == 0 && opened.link() != nil)
    }
    for place in try ["glide", "characterParams", "patchName"].map({ try #require(order.firstIndex(of: $0)) }) {
      var values = Array(repeating: "null", count: order.count)
      values[tempo] = "90"
      values[place] = setting
      let sent = try? PatchFile(link: link("[\"x\",\(values.joined(separator: ","))]"))
      #expect((sent != nil) == opens && sent?.fields[order[place]] == nil, "a link with \(words) for \(order[place])")
    }
    // What only the app has stands last in a link, by its names.
    let own = try? PatchFile(link: link(#"["x",{"app":{"soundMode":\#(setting),"landscapeReach":0.5}}]"#))
    #expect((own != nil) == opens && own?.fields["soundMode"] == nil, "the app's own with \(words)")
  }
  #expect(throws: PatchFile.Problem.damagedLink) { try PatchFile(link: link(#"["x",\#(deep)]"#)) }
  // In UTF-16 too, which Apple's reader takes for JSON.
  #expect(throws: PatchFile.Problem.notAPatch) { try PatchFile(data: #require(String(decoding: file(deep), as: UTF8.self).data(using: .utf16))) }
}

@Test func theLastSoundCannotEndTheApp() throws {
  for (setting, opens) in bad {
    let patch = String(decoding: file(setting), as: UTF8.self)
    let last = LastSound(data: Data(#"{"id":"x","patch":\#(patch),"sound":\#(patch),"device":{"volume":-1e999,"limiterCeiling":-3}}"#.utf8))
    #expect((last != nil) == opens)
    if let last {
      #expect(last.sound.fields.keys.sorted() == ["bpm"] && last.device == ["limiterCeiling": -3])
      #expect(try LastSound(data: last.data()) != nil)
    }
  }
}

@MainActor @Test func savedPatchesCannotEndTheApp() throws {
  final class Sky: Cloud {
    var things: [String: Data] = [:]
    var keys: [String] { Array(things.keys) }
    func read(_ key: String) -> Data? { things[key] }
    func write(_ data: Data, _ key: String) { things[key] = data }
    func remove(_ key: String) { things[key] = nil }
  }
  let folder = URL.temporaryDirectory.appending(path: "chroma-\(UUID().uuidString)"), sky = Sky()
  defer { try? FileManager.default.removeItem(at: folder) }
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  for (setting, _) in bad + [("1", true)] {
    let here = UUID().uuidString, there = UUID().uuidString
    try file(setting, #""id":"\#(here)","changed":5,"#).write(to: folder.appending(path: "\(here).json"))
    sky.things[there] = PatchFile.packed(file(setting, #""id":"\#(there)","changed":5,"#))
  }
  let library = Library(folder: folder, cloud: sky)
  #expect(library.patches.count == 2, "the good one of each place, and no other")
  try library.save(Patch(name: "One", fields: ["bpm": 90]), as: "One")
  #expect(Library(folder: folder, cloud: sky).patches.count == 3)
}

@Test func savedPathsCannotEndTheApp() {
  for (setting, opens) in bad {
    let good = String(decoding: { var shelf = PathShelf(); shelf.save(["t", "t"], as: "Good"); return shelf.data() }(), as: UTF8.self).dropFirst().dropLast()
    #expect(PathShelf(data: Data("[\(setting),\(good)]".utf8)).paths.map(\.name) == (opens ? ["Good"] : []))
  }
}

/// Brackets in a name are letters, and a real patch is nowhere near the limit.
@Test func theDepthIsCountedOutsideOfWords() throws {
  let name = String(repeating: "[{", count: 100) + #"\"[\\"#
  let kept = try JSONSerialization.data(withJSONObject: ["app": "chromesthesia", "version": 1, "name": name, "data": ["bpm": 90]])
  #expect(try PatchFile(data: kept).fields["bpm"] as? Int == 90)
  func nested(_ levels: Int) -> Data { Data((String(repeating: "[", count: levels) + String(repeating: "]", count: levels)).utf8) }
  #expect(OutsideJSON.read(nested(OutsideJSON.deepest)) != nil && OutsideJSON.read(nested(OutsideJSON.deepest + 1)) == nil)
}
