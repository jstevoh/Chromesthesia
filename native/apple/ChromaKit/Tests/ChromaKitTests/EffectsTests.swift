import Testing
@testable import ChromaKit

/// Two seconds of a plain patch, one side.
private func play(_ change: (Engine) -> Void) throws -> [Float] {
  let engine = Engine(sampleRate: 48000)
  engine.load(Patch(name: "Bare", fields: ["characterEffect": "none"]))
  change(engine)
  engine.setPicture(try #require(Pixels(quarters(blueGreen: 0.5), filling: 2)))
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 512), right = left, heard: [Float] = []
  for _ in 0..<188 {
    engine.render(left: &left, right: &right, frames: 512)
    heard += left
  }
  return heard
}

@Test func theMenusAreTheEnginesEffects() {
  #expect(EffectSlot.all.map(\.id) == ["character", "movement", "diffusion", "texture"])
  for slot in EffectSlot.all {
    #expect(slot.effects.map(\.id) == slot.chooser.choices)
    #expect(slot.sliders.effect == slot.chooser)
    for (n, effect) in slot.effects.enumerated() {
      #expect((0..<slot.sliders.count).filter { slot.sliders.slider($0, of: n) != nil }.count == effect.sliders.count, "\(effect.name)")
    }
  }
}

@Test func anotherEffectStartsWhereItUsuallyDoes() throws {
  let engine = Engine(sampleRate: 48000), slot = EffectSlot.all[0]
  func sliders() -> [Double] { (0..<3).map { engine[slot.sliders, $0] } }
  engine.load(Patch(name: "Driven", fields: ["characterEffect": "drive", "characterParams": ["drive": 0.2]]))
  engine.choose(1, in: slot) // the one that is there keeps its own
  #expect(sliders() == [0.2, 0.7, 1])
  engine.choose(3, in: slot)
  #expect(engine[slot.chooser] == 3 && sliders() == [0.5, 0.6, 0.8])
}

@Test func everyEffectAndOutputSliderIsHeard() throws {
  let plain = try play { _ in }
  #expect(plain.contains { abs($0) > 0.01 }, "nothing plays, so this measures nothing")
  func isHeard(_ name: String, _ change: (Engine) -> Void) throws {
    let most = zip(plain, try play(change)).reduce(Float(0)) { max($0, abs($1.0 - $1.1)) }
    #expect(most > 0.001, "\(name) changes nothing")
  }
  for slot in EffectSlot.all {
    for n in 1..<slot.effects.count { try isHeard(slot.effects[n].name) { $0.choose(n, in: slot) } }
  }
  for (key, value) in [("masterReverbSend", 1.0), ("masterCompression", 1), ("masterSaturation", 1), ("masterFilterCutoff", 0.2)] {
    try isHeard(key) { $0[.named(key)] = value }
  }
}
