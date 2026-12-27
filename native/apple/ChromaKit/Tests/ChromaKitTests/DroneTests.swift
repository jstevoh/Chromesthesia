import Testing
@testable import ChromaKit

private func shipped(_ name: String) throws -> Drone { try #require(Drone.shipped.first { $0.name == name }) }

/// Two seconds of the drone, one side, with the scanner silent.
private func play(_ change: (Engine) -> Void) -> [Float] {
  let engine = Engine(sampleRate: 48000)
  engine.load(Patch(name: "Drone alone", fields: ["isSynthMatrixEnabled": false]))
  change(engine)
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 512), right = left, heard: [Float] = []
  for _ in 0..<188 {
    engine.render(left: &left, right: &right, frames: 512)
    heard += left
  }
  return heard
}
private func most(_ sound: [Float]) -> Float { sound.reduce(0) { max($0, abs($1)) } }

@Test func theDroneHasTheSameMenusOfEffects() {
  #expect(EffectSlot.drone.map(\.id) == ["droneCharacter", "droneMovement", "droneDiffusion", "droneTexture"])
  for (its, scanners) in zip(EffectSlot.drone, EffectSlot.all) {
    #expect(its.effects.map(\.id) == its.chooser.choices && its.sliders.effect == its.chooser && its.name == scanners.name)
  }
}

@Test func startsOnFourHarmonicsAsTheWeb() {
  let engine = Engine(sampleRate: 48000), plain = Patch(name: "Plain", fields: [:])
  engine.load(plain)
  #expect((0..<4).map { engine[.named("droneVoices.freq"), $0] } == [55, 110, 165, 220])
  #expect((0..<4).map { engine[.named("droneVoices.pan"), $0] } == [-0.5, 0.5, -0.5, 0.5])
  #expect(!engine.isMoved(from: plain) && engine[.named("isDroneEnabled")] == 0)
}

@Test func everyDroneIsHeardAndSwitchesOff() throws {
  #expect(most(play { _ in }) == 0, "the drone plays before it is on")
  #expect(Drone.shipped.count == 33)
  for drone in Drone.shipped {
    #expect(most(play { $0.play(drone, after: nil) }) > 0.01, "\(drone.name) is silent")
    let off = play { $0.play(drone, after: nil); $0.setDrone(false) }
    #expect(most(off) == 0, "\(drone.name) plays on")
  }
}

/// What a scene or a preset brought goes with it; what was set by hand stays (the web's applyDronePreset).
@Test func aDroneLeavesNothingBehind() throws {
  let engine = Engine(sampleRate: 48000)
  func value(_ key: String) -> Double { engine[.named(key)] }
  let scene = try shipped("Deep Space Drone"), hum = try shipped("Industrial Hum"), tide = try shipped("Slow Tide")
  engine.load(Patch(name: "Plain", fields: [:]))
  engine.play(scene, after: nil)
  #expect(value("droneMasterVolume") == 0.6 && value("droneLfoAmount") == 300 && value("droneReverbSend") == 0.4 && value("droneTrim") == scene.trim)
  engine.play(hum, after: scene)
  #expect(value("isDroneEnabled") == 1 && value("droneMasterVolume") == 0.5 && value("droneFilterCutoff") == 1200 && value("droneTrim") == hum.trim)
  #expect(["droneLfoAmount", "droneSaturation", "droneReverbSend", "droneSubAmount"].allSatisfy { value($0) == 0 })

  for (key, by) in [("droneMasterVolume", 0.3), ("droneLfoAmount", 200), ("droneReverbSend", 0.7), ("droneSaturation", 0.2)] { engine[.named(key)] = by }
  engine.play(try shipped("Vortex"), after: hum)
  #expect(value("droneMasterVolume") == 0.3 && value("droneLfoAmount") == 200 && value("droneReverbSend") == 0.7 && value("droneSaturation") == 0.2)
  engine.play(tide, after: try shipped("Vortex")) // a Rack drone has its own room, and an LFO
  #expect(value("droneReverbSend") == 0 && value("droneMasterVolume") == 0.3)
  engine.play(hum, after: tide)
  #expect(value("droneLfoAmount") == 0)
}

@Test func aShippedPatchSwitchesTheDroneOffAndKeepsIt() throws {
  let engine = Engine(sampleRate: 48000), first = Patch.shipped[0], next = Patch.shipped[1], tide = try shipped("Slow Tide")
  engine.load(first)
  engine.play(tide, after: nil)
  engine[.named("droneSpread")] = 0.77
  let sound = engine.sound(of: first).named(after: tide)
  #expect(sound.drone == tide && PatchFile(sound).patch.drone == tide)

  let kept = next.keepingDrone(of: sound)
  engine.load(kept)
  #expect(engine[.named("isDroneEnabled")] == 0 && engine[.named("droneSpread")] == 0.77 && engine[.named("droneTrim")] == tide.trim)
  #expect(kept.drone == tide && kept.name == next.name && !engine.isMoved(from: kept))
  #expect(kept.fields["bpm"] as? Double == next.fields["bpm"] as? Double)

  // One that was saved has a drone of its own, or none.
  let saved = Patch(id: "mine", name: "Mine", fields: [:])
  #expect(saved.keepingDrone(of: sound).drone == nil)
}

@Test func aShippedPatchWithADroneOfItsOwnBringsItAlong() throws {
  let engine = Engine(sampleRate: 48000), first = Patch.shipped[0], tide = try shipped("Slow Tide")
  func value(_ key: String) -> Double { engine[.named(key)] }
  func isOn(_ patch: Patch, _ key: String) -> Bool { patch.fields[key] as? Bool ?? false }
  let whole = Patch.shipped.filter { isOn($0, "isDroneEnabled") || isOn($0, "isDroneSequencerEnabled") }
  #expect(whole.count >= 10)
  for patch in whole {
    engine.load(first)
    engine.play(tide, after: nil)
    engine[.named("droneSpread")] = 0.77
    let next = patch.keepingDrone(of: engine.sound(of: first).named(after: tide))
    engine.load(next)
    #expect(next.drone == nil && !engine.isMoved(from: next), "\(patch.name)")
    #expect(value("droneSpread") != 0.77, "\(patch.name)")
    #expect(value("droneTrim") == 0, "\(patch.name)")
    for key in Patch.droneSwitches {
      let sounds = value(key) == 1
      #expect(sounds == isOn(patch, key), "\(patch.name) \(key)")
    }
    // The next one is the scanner's alone again, and one tap brings this drone back.
    let kept = first.keepingDrone(of: engine.sound(of: next))
    engine.load(kept)
    #expect(value("isDroneEnabled") == 0, "\(patch.name)")
    #expect(value("isDroneSequencerEnabled") == 0, "\(patch.name)")
    #expect(!engine.isMoved(from: kept), "\(patch.name)")
    if let level = kept.fields["droneMasterVolume"] as? Double {
      let own: Double = patch.fields["droneMasterVolume"] as? Double ?? Parameter.named("droneMasterVolume").usual
      #expect(level == own, "\(patch.name)")
    }
  }
}

@Test func everyDroneControlIsHeard() throws {
  // An LFO and a Rack voice beside three plain ones, so that nothing here rests.
  func start(_ engine: Engine) {
    engine[.named("droneLfoAmount")] = 300
    engine[.named("droneVoices.type"), 3] = Double(Parameter.named("droneVoices.type").choices.firstIndex(of: "bell") ?? 0) // whose Decay is heard while it is held
    engine[.named("droneRack.echo")] = 0.5
    engine[.named("droneRack.shimmer")] = 0.3
    engine.setDrone(true)
  }
  let plain = play(start)
  #expect(most(plain) > 0.01, "nothing plays, so this measures nothing")
  func isHeard(_ name: String, _ change: (Engine) -> Void) {
    let apart = most(zip(plain, play { start($0); change($0) }).map { $0 - $1 })
    #expect(apart > 0.0005, "\(name) changes nothing")
  }
  let moves: [(String, Double)] = [
    ("droneMasterVolume", 0.9), ("droneFilterCutoff", 200), ("droneFilterResonance", 12), ("droneSpread", 0.9), ("droneSaturation", 0.8), ("droneReverbSend", 0.8), ("droneSubAmount", 0.8),
    ("droneLfoTarget", 1), ("droneLfoFreq", 5), ("droneLfoAmount", 1500),
    ("droneRack.timbre", 0.9), ("droneRack.tone", 0.1), ("droneRack.decay", 0.1), ("droneRack.body", 1), ("droneRack.drift", 0), ("droneRack.space", 1), ("droneRack.size", 0.1),
    ("droneRack.shimmer", 1), ("droneRack.echo", 1), ("droneRack.echoTime", 0.1), ("droneRack.echoFeedback", 0.9),
  ]
  for (key, value) in moves { isHeard(key) { $0[.named(key)] = value } }
  for voice in 0..<3 {
    for (part, value) in [("type", 4.0), ("freq", 300), ("volume", 0), ("detune", 40), ("adsr.attack", 1.5), ("adsr.decay", 1), ("adsr.sustain", 0.2)] {
      isHeard("\(part) of voice \(voice + 1)") { $0[.named("droneVoices.\(part)"), voice] = value }
    }
  }
  for slot in EffectSlot.drone { isHeard(slot.id) { $0.choose(1, in: slot) } }
}
