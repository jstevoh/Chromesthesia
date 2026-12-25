import Foundation
import Testing
@testable import ChromaKit

private func shipped(_ name: String) throws -> StepSequence { try #require(StepSequence.shipped.first { $0.name == name }) }
private func drone(_ name: String) throws -> Drone { try #require(Drone.shipped.first { $0.name == name }) }

/// Two and a half seconds of the sequencer, one side, with the scanner silent. `after` comes once it plays.
private func play(_ change: (Engine) -> Void, after: (Engine) -> Void = { _ in }) -> [Float] {
  let engine = Engine(sampleRate: 48000)
  engine.load(Patch(name: "Sequencer alone", fields: ["isSynthMatrixEnabled": false]))
  change(engine)
  engine.setPlaying(true)
  after(engine)
  var left = [Float](repeating: 0, count: 512), right = left, heard: [Float] = []
  for _ in 0..<235 {
    engine.render(left: &left, right: &right, frames: 512)
    heard += left
  }
  return heard
}
private func most(_ sound: [Float]) -> Float { sound.reduce(0) { max($0, abs($1)) } }

@Test func theSequencerHasTheSameMenusOfEffects() {
  #expect(EffectSlot.sequencer.map(\.id) == ["seqCharacter", "seqMovement", "seqDiffusion", "seqTexture"])
  for (its, scanners) in zip(EffectSlot.sequencer, EffectSlot.all) {
    #expect(its.effects.map(\.id) == its.chooser.choices && its.sliders.effect == its.chooser && its.name == scanners.name)
  }
}

@Test func everySequenceIsHeardAndSwitchesOff() {
  #expect(StepSequence.shipped.count == 20)
  for sequence in StepSequence.shipped {
    #expect(most(play { $0.play(sequence, after: nil) }) > 0.005, "\(sequence.name) is silent")
    let off = play { $0.play(sequence, after: nil); $0[.named("isDroneSequencerEnabled")] = 0 }
    #expect(most(off) == 0, "\(sequence.name) plays on")
  }
}

/// As the web starts it: no step on, the fourth voice noise, and names of its own.
@Test func theSequencerStartsAsTheWebs() {
  let engine = Engine(sampleRate: 48000), wave = Parameter.named("droneSequencerVoices.type")
  engine.load(Patch(name: "Plain", fields: [:]))
  #expect((0..<4).map { wave.choices[Int(engine[wave, $0])] } == ["sine", "sine", "sine", "auto"])
  #expect(Patch.voiceNames(in: [:]) == ["Lead", "Bass", "Pad", "Perc"])
  #expect(engine.step == nil)
}

@Test func aSequenceLeavesTheRest() throws {
  let engine = Engine(sampleRate: 48000), swing = Parameter.named("droneSequencerSwing"), timbre = Parameter.named("seqRack.timbre")
  let first = Patch.shipped[0], pulse = try shipped("Minimal Pulse"), coast = try shipped("West Coast"), scene = try drone("Deep Space Drone")
  engine.load(first)
  engine[swing] = 0.3
  engine[timbre] = 0.9
  engine.play(pulse, after: nil) // a scene's swing goes
  #expect(engine[swing] == 0 && engine[.named("droneSequencerBpm")] == 124 && engine[timbre] == 0.9 && engine[.named("isDroneSequencerEnabled")] == 1)
  engine[swing] = 0.3
  engine.play(coast, after: pulse) // one set by hand stays, and this one brings the Rack's dials
  #expect(engine[swing] == 0.3 && engine[timbre] == 0.5)

  let sound = engine.sound(of: first).named(after: coast)
  #expect(sound.sequence == coast && Patch.voiceNames(in: sound.fields) == ["Ping", "Answer", "Bass", "Glint"])
  #expect(PatchFile(sound).patch.sequence == coast)
  // A scene has a sequence of its own, also when it is the scene that was there before.
  let scened = sound.named(after: scene), again = scened.named(after: coast).named(after: scene)
  #expect(scened.sequence == nil && again.sequence == nil)
  #expect(Patch.voiceNames(in: again.fields) == Patch.voiceNames(in: scene.fields))
}

@Test func aShippedPatchSwitchesTheSequencerOffAndKeepsIt() throws {
  let engine = Engine(sampleRate: 48000), first = Patch.shipped[0], next = Patch.shipped[1], coast = try shipped("West Coast")
  engine.load(first)
  engine.play(coast, after: nil)
  engine.choose(2, in: EffectSlot.sequencer[1])
  engine[.named("isSequencerGenerative")] = 1
  engine[.named("sequencerMutationRate")] = 0.11
  let sound = engine.sound(of: first).named(after: coast), kept = next.keepingDrone(of: sound)
  engine.load(kept)
  func value(_ key: String) -> Double { engine[.named(key)] }
  #expect(value("isDroneSequencerEnabled") == 0 && value("droneSequencerBpm") == 92 && value("seqRack.timbre") == 0.5)
  #expect(value("seqMovementEffect") == 2 && value("isSequencerGenerative") == 1 && value("sequencerMutationRate") == 0.11)
  #expect(kept.sequence == coast && !engine.isMoved(from: kept))
  // What is the scanner's is the new patch's.
  for key in ["bpm", "sequenceLength", "isSequencerEnabled"] { #expect(kept.fields[key] as? NSNumber == next.fields[key] as? NSNumber, "\(key)") }
}

@Test func aTappedStepIsHeardAndTheStepIsTold() {
  #expect(most(play { _ in }) == 0)
  #expect(most(play({ _ in }) { $0.playStep(3, voice: 1) }) > 0.005, "a tapped step is silent")
  let engine = Engine(sampleRate: 48000)
  engine[.named("isDroneSequencerEnabled")] = 1 // 120 beats a minute, so a step each eighth of a second
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 480), right = left, seen: [Int] = []
  for _ in 0..<100 {
    engine.render(left: &left, right: &right, frames: 480)
    if let step = engine.step, step != seen.last { seen.append(step) }
  }
  #expect(seen == Array(0..<8))
}

private struct Seeded: RandomNumberGenerator {
  var state: UInt64 = 7
  mutating func next() -> UInt64 { // SplitMix64
    state &+= 0x9E37_79B9_7F4A_7C15
    var z = state
    z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
    z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
    return z ^ (z >> 31)
  }
}

@Test func aRandomPatternKeepsToTheScale() throws {
  let engine = Engine(sampleRate: 48000), scale = Parameter.named("scaleName"), pitch = Parameter.named("droneSequencerVoices.pitch"), isOn = Parameter.named("droneSequencerVoices.steps")
  engine[scale] = Double(try #require(scale.choices.firstIndex(of: "Pentatonic Minor")))
  engine[.named("rootNoteIndex")] = 2
  var chance = Seeded()
  engine.shuffleSteps(by: &chance)
  let notes = (0..<64).map { Int(engine[pitch, $0]) }
  #expect(Set(notes.map { ($0 - 2) % 12 }) == [0, 3, 5, 7, 10])
  #expect(notes.allSatisfy { (26...60).contains($0) } && Set(notes).count > 10)
  #expect((8...32).contains((0..<64).filter { engine[isOn, $0] == 1 }.count), "about three in ten are on")
}

@Test func everySequencerControlIsHeard() {
  // Three plain voices and one of the Rack, on every other step or, for the swing, on each.
  // Nothing here rests.
  func start(_ engine: Engine) {
    let types = Parameter.named("droneSequencerVoices.type")
    for (voice, name) in ["sine", "triangle", "square", "bell"].enumerated() { engine[types, voice] = Double(types.choices.firstIndex(of: name) ?? 0) }
    for place in 0..<64 where place % 2 == 0 || place > 48 { engine[.named("droneSequencerVoices.steps"), place] = 1 }
    engine[.named("scaleName")] = 1
    for place in 0..<64 { engine[.named("droneSequencerVoices.pitch"), place] = 61 } // out of the scale, which only the link brings it to
    engine[.named("seqRack.shimmer")] = 0.3
    engine[.named("isDroneSequencerEnabled")] = 1
  }
  let plain = play(start)
  #expect(most(plain) > 0.01, "nothing plays, so this measures nothing")
  func isHeard(_ name: String, _ change: (Engine) -> Void) {
    let apart = most(zip(plain, play { start($0); change($0) }).map { $0 - $1 })
    #expect(apart > 0.0005, "\(name) changes nothing")
  }
  let moves: [(String, Double)] = [
    ("droneSequencerOverallVolume", 0.4), ("droneSequencerBpm", 90), ("droneSequencerSwing", 0.4), ("droneSequencerLinkToMatrix", 1),
    ("seqRack.timbre", 0.9), ("seqRack.tone", 0.1), ("seqRack.decay", 0.1), ("seqRack.hold", 1), ("seqRack.body", 1), ("seqRack.drift", 1), ("seqRack.space", 1), ("seqRack.size", 0.1),
    ("seqRack.shimmer", 1), ("seqRack.echo", 1), ("seqRack.echoTime", 0.1), ("seqRack.echoFeedback", 0.9),
  ]
  for (key, value) in moves { isHeard(key) { $0[.named(key)] = value } }
  isHeard("the scan's tempo") { $0[.named("droneSequencerSyncToGlobal")] = 1; $0[.named("bpm")] = 77 }
  isHeard("Generative") { $0[.named("isSequencerGenerative")] = 1; $0[.named("sequencerMutationRate")] = 1 }
  for voice in 0..<3 {
    let own: [(String, Double)] = [("Voices.type", 4), ("MasterVolumes", 0.2), ("Voices.adsr.attack", 0.05), ("Voices.adsr.decay", 0.5), ("Voices.adsr.sustain", 0), ("Voices.adsr.release", 1)]
    for (part, value) in own { isHeard("\(part) of voice \(voice + 1)") { $0[.named("droneSequencer\(part)"), voice] = value } }
    let steps: [(String, Double)] = [("steps", 0), ("pitch", 72), ("volume", 0.1), ("duration", 1), ("probability", 0)]
    for (part, value) in steps { isHeard("\(part) of a step of voice \(voice + 1)") { $0[.named("droneSequencerVoices.\(part)"), voice * Parameter.steps + 2] = value } }
  }
  for slot in EffectSlot.sequencer { isHeard(slot.id) { $0.choose(1, in: slot) } }
}
