import Foundation
import Testing
@testable import ChromaKit

@Suite struct StagePadsTests {
  @Test func aLearnedPadActsOnceForEachPress() {
    var pads = StagePads()
    #expect(pads.hear(status: 0x99, 36, 100) == .notMine, "a pad works before it is learned")
    pads.learning = .black
    #expect(pads.hear(status: 0x99, 36, 100) == .learned(.init(isNote: true, number: 36, channel: 9)))
    #expect(pads.learning == nil)
    #expect(pads.hear(status: 0x89, 36, 0) == .nothing)
    for _ in 0..<2 {
      #expect(pads.hear(status: 0x99, 36, 1) == .act(.black))
      #expect(pads.hear(status: 0x99, 36, 0) == .nothing, "a note of no strength is one let go")
    }
    #expect(pads.hear(status: 0x90, 36, 100) == .notMine, "another channel's key is a player's")
    #expect(pads.hear(status: 0xb9, 36, 100) == .notMine, "a controller of the same number is another thing")
  }
  @Test func aPedalThatSlidesActsOnce() {
    var pads = StagePads(pads: [.patch: .init(isNote: false, number: 64, channel: 0)]), acts = 0
    for _ in 0..<3 {
      for data in Array(0...127) + Array((0...127).reversed()) where pads.hear(status: 0xb0, 64, UInt8(data)) == .act(.patch) { acts += 1 }
    }
    #expect(acts == 3)
  }
  @Test func learningWaitsForAPress() {
    var pads = StagePads()
    pads.learning = .points
    #expect(pads.hear(status: 0x80, 40, 0) == .notMine, "a key let go was learned")
    #expect(pads.hear(status: 0xb0, 4, 10) == .notMine, "a pedal that rests was learned")
    #expect(pads.hear(status: 0xb0, 123, 127) == .notMine, "all notes off was learned")
    #expect(pads.hear(status: 0xe0, 0, 64) == .notMine, "a bend was learned")
    #expect(pads.learning == .points)
  }
  @Test func onePadHasOneAction() {
    let pad = StagePads.Pad(isNote: true, number: 40, channel: 0)
    var pads = StagePads(pads: [.black: pad])
    pads.bind(.picture, to: pad)
    #expect(pads.pads == [.picture: pad])
    pads.bind(.picture, to: nil)
    #expect(pads.pads.isEmpty)
  }
  @Test func theyAreKept() throws {
    let pads: [StagePads.Action: StagePads.Pad] = [.black: .init(isNote: true, number: 36, channel: 9), .patch: .init(isNote: false, number: 64, channel: 0)]
    let data = try JSONEncoder().encode(pads)
    #expect(String(decoding: data, as: UTF8.self).contains("\"black\""))
    #expect(try JSONDecoder().decode([StagePads.Action: StagePads.Pad].self, from: data) == pads)
  }
}
