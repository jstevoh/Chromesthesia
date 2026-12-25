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
    let set: [(String, Int, Double)] = [("soundMode", 0, 3), ("colourCount", 0, 5), ("colourSpread", 0, 1.5), ("colourTone", 0, 0.25), ("colourOn", 2, 0)]
    for (key, nth, value) in set { engine[.named(key), nth] = value }
    let kept = try PatchFile(data: PatchFile(engine.sound(of: Patch.shipped[0])).data())
    #expect(kept.leftOut == 0)
    let other = Engine(sampleRate: 48000)
    other.load(kept.patch)
    for (key, nth, value) in set { #expect(other[.named(key), nth] == value, "\(key)") }
    #expect(other[.named("colourOn"), 1] == 1)
    // A patch from before the mode plays as it did.
    other.load(Patch.shipped[1])
    for p in Parameter.all where p.key == "soundMode" || p.key.hasPrefix("colour") { for nth in 0..<p.count { #expect(other[p, nth] == p.usual, "\(p.key)") } }
  }
}
