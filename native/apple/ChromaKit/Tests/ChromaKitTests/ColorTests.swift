import Foundation
import Testing
@testable import ChromaKit

struct ColorTests {
  /// Red, white and blue, side by side.
  private let flag = Pixels(width: 90, height: 60, rgba: (0..<(90 * 60)).flatMap { k -> [UInt8] in [[214, 32, 32, 255], [245, 245, 245, 255], [16, 24, 96, 255]][k % 90 / 30] })

  @Test func findsThePicturesColors() {
    let engine = Engine(sampleRate: 48000)
    #expect(engine.colors().isEmpty)
    engine.setPicture(flag)
    #expect(engine.colors().map(\.instrument) == ["Flute", "Reed", "Clarinet"])
    #expect(engine.colors().allSatisfy { abs($0.share - 1.0 / 3) < 0.03 })
    engine[.named("colourCount")] = 2
    #expect(engine.colors().count == 2)
  }

  @Test func aPatchKeepsThem() throws {
    let engine = Engine(sampleRate: 48000)
    engine.load(Patch.shipped[0])
    #expect(engine[.named("soundMode")] == 0)
    let set: [(String, Int, Double)] = [("soundMode", 0, 2), ("colourCount", 0, 5), ("colourSpread", 0, 1.5), ("colourTone", 0, 0.25), ("colourOn", 2, 0)]
    for (key, nth, value) in set { engine[.named(key), nth] = value }
    let sent = PatchFile(engine.sound(of: Patch.shipped[0])), other = Engine(sampleRate: 48000)
    #expect(sent.fields["colourOn"] as? [Bool] == [true, true, false, true, true, true])
    for kept in [try PatchFile(data: sent.data()), try PatchFile(link: #require(sent.link()).absoluteString)] {
      #expect(kept.leftOut == 0)
      other.load(kept.patch)
      for (key, nth, value) in set { #expect(other[.named(key), nth] == value, "\(key)") }
      #expect(other[.named("colourOn"), 1] == 1)
    }
    // A patch from before the mode plays as it did.
    other.load(Patch.shipped[1])
    for p in Parameter.all where p.key == "soundMode" || p.key.hasPrefix("colour") && p.key != "colourMode" { for nth in 0..<p.count { #expect(other[p, nth] == p.usual, "\(p.key)") } }
  }

  @Test func showsItOffInPatchesOfItsOwn() {
    let own = Patch.shipped.filter { $0.fields["soundMode"] as? String == "colour" }, engine = Engine(sampleRate: 48000)
    #expect(own.count >= 3 && own.filter { $0.fields["isDroneEnabled"] == nil }.allSatisfy { $0.group == "Color patches, only in the app" })
    for patch in own {
      engine.load(patch)
      #expect(engine.mode == "colour" && !engine.isMoved(from: patch), "\(patch.name)")
    }
  }

  @Test func aStrangersColorsAreReadWithCare() throws {
    for bad in [#""colourOn":[true]"#, #""colourOn":[1,1,1,1,1,1]"#, #""colourCount":"four""#, #""colourTone":true"#] {
      let file = try PatchFile(data: Data(#"{"app":"chromesthesia","version":1,"name":"x","data":{"bpm":90,\#(bad)}}"#.utf8))
      #expect(file.leftOut == 1, "\(bad)")
    }
    let engine = Engine(sampleRate: 48000)
    engine.load(Patch(name: "x", fields: ["soundMode": "colour", "colourCount": 1e9]))
    #expect(engine[.named("colourCount")] == 6)
  }

  @Test func tellsWhatItDoesInTheLegend() throws {
    let engine = Engine(sampleRate: 48000)
    engine.load(try #require(Patch.shipped.first))
    #expect(engine.legend().pitch == "Color picks the note")
    engine[.named("soundMode")] = 3
    #expect(engine.mode == "colour")
    let legend = engine.legend()
    #expect(legend.kind == .ramp && legend.trait == "height" && legend.pitch == "Color picks the instrument. Higher up is higher" && legend.loud == "Brighter is louder")
    for voice in 0..<16 { engine[.named("voiceMappings.frequency"), voice] = Double(try #require(Parameter.named("voiceMappings.frequency").choices.firstIndex(of: "x"))) }
    #expect(engine.legend().pitch == "Color picks the instrument. Further right is higher")
  }
}
