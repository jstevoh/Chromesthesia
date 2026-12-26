import CoreGraphics
import Testing
@testable import ChromaKit

/// A picture with four coloured quarters: red, green over blue, white. `blueGreen` lightens the blue.
func quarters(width: Int = 400, height: Int = 200, blueGreen: Double = 0) -> CGImage {
  let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  let w = width / 2, h = height / 2 // Core Graphics counts up from the bottom
  for (r, g, b, x, y) in [(1.0, 0.0, 0.0, 0, h), (0, 1, 0, w, h), (0, blueGreen, 1, 0, 0), (1, 1, 1, w, 0)] {
    context.setFillColor(red: r, green: g, blue: b, alpha: 1)
    context.fill(CGRect(x: x, y: y, width: w, height: h))
  }
  return context.makeImage()!
}

private func render(_ engine: Engine, seconds: Double) -> (peak: Float, last: Float) {
  let frames = 512, blocks = Int(seconds * engine.sampleRate) / frames
  var left = [Float](repeating: 0, count: frames), right = left, peak: Float = 0, last: Float = 0
  for _ in 0..<blocks {
    engine.render(left: &left, right: &right, frames: frames)
    last = zip(left, right).reduce(0) { max($0, abs($1.0), abs($1.1)) }
    #expect(last.isFinite)
    peak = max(peak, last)
  }
  return (peak, last)
}

@Test func readsAPictureTheRightWayUp() throws {
  let p = try #require(Pixels(quarters(), filling: 2))
  func at(_ x: Int, _ y: Int) -> [UInt8] { Array(p.rgba[((y * p.width + x) * 4)..<((y * p.width + x) * 4 + 3)]) }
  #expect(at(40, 40) == [255, 0, 0])
  #expect(at(280, 40) == [0, 255, 0])
  #expect(at(40, 140) == [0, 0, 255])
  #expect(at(280, 140) == [255, 255, 255])
}

@Test func readsOnlyWhatShows() throws {
  // A tall view of a wide picture shows its middle: red still ends halfway across.
  let p = try #require(Pixels(quarters(), filling: 0.5))
  let row = (0..<p.width).map { p.rgba[(20 * p.width + $0) * 4] }
  #expect(abs(row.filter { $0 > 127 }.count - p.width / 2) <= 1)
}

@Test func everyPatchPlays() throws {
  #expect(Patch.shipped.count >= 50)
  #expect(Patch.shipped.first?.name == "First Light")
  // Pure blue is darker (0.07) than what some patches answer to (0.1), here and on the web.
  let picture = try #require(Pixels(quarters(blueGreen: 0.5), filling: 2))
  for patch in Patch.shipped {
    let engine = Engine(sampleRate: 48000)
    engine[.named("volume")] = 0.25
    engine.load(patch)
    #expect(engine[.named("volume")] == 0.25, "a patch leaves the volume alone")
    #expect(engine[.named("baseFreq")] == (patch.fields["baseFreq"] as? Double), "\(patch.name)")
    for (key, axis) in [("formulaX", Engine.Axis.x), ("formulaY", .y)] {
      #expect(throws: Never.self, "\(patch.name) \(key)") { try engine.setFormula(#require(patch.fields[key] as? String), for: axis) }
    }
    engine.setPicture(picture)
    engine.setPlaying(true)
    let heard = render(engine, seconds: 2)
    #expect(heard.peak > 0.001 && heard.peak <= 0.892, "\(patch.name) peaks at \(heard.peak)")
    engine.setPlaying(false)
    #expect(render(engine, seconds: 2).last < 0.0001, "\(patch.name) goes on after Stop")
  }
}

@Test func readsARackPatch() throws {
  let engine = Engine(sampleRate: 48000)
  func number(_ key: String, _ nth: Int = 0) -> Double { engine[.named(key), nth] }
  func chosen(_ key: String, _ nth: Int = 0) -> String { Parameter.named(key).choices[Int(number(key, nth))] }
  engine.load(try #require(Patch.shipped.first { $0.name == "Wind Harp" }))
  #expect(chosen("rack.model") == "string" && chosen("rack.bed") == "none")
  #expect(number("rack.level") == 0.95 && number("rack.rate") == 0.6)
  #expect(chosen("rack.cables.from", 2) == "note" && chosen("rack.cables.to", 2) == "tone" && number("rack.cables.amount", 2) == -0.25)
  // The next patch has no Rack, and takes its cables away.
  engine.load(try #require(Patch.shipped.first))
  #expect(chosen("rack.model") == "none" && number("rack.cables.amount", 2) == 0)
}

@Test func readsASequence() throws {
  let engine = Engine(sampleRate: 48000), pitch = Parameter.named("droneSequencerVoices.pitch")
  #expect(pitch.hasSteps && pitch.count == 4 * Parameter.steps && !Parameter.named("voiceWaveShapes").hasSteps)
  // In pieces, because the compiler gives up on one long one.
  func note(_ v: Int, _ step: Int) -> Int { 40 + 10 * v + step }
  func voice(_ v: Int) -> [String: Any] {
    let pitch: [Int] = (0..<16).map { note(v, $0) }, steps: [Bool] = (0..<16).map { $0 == v }, adsr: [String: Double] = ["attack": 0.1 * Double(v)]
    return ["type": v == 2 ? "bell" : "auto", "pitch": pitch, "steps": steps, "adsr": adsr]
  }
  let voices: [[String: Any]] = (0..<4).map(voice)
  engine.load(Patch(name: "Steps", fields: ["isDroneSequencerEnabled": true, "droneSequencerVoices": voices]))
  let isOn = Parameter.named("droneSequencerVoices.steps")
  for v in 0..<4 {
    for step in 0..<16 {
      let nth = v * Parameter.steps + step
      #expect(engine[pitch, nth] == Double(note(v, step)), "voice \(v), step \(step)")
      #expect(engine[isOn, nth] == (step == v ? 1.0 : 0.0), "voice \(v), step \(step)")
    }
  }
  let wave = Parameter.named("droneSequencerVoices.type")
  #expect(wave.choices[Int(engine[wave, 2])] == "bell" && engine[.named("droneSequencerVoices.adsr.attack"), 1] == 0.1)
  // The next patch has no sequence.
  engine.load(try #require(Patch.shipped.first))
  #expect(engine[.named("isDroneSequencerEnabled")] == 0 && engine[pitch, 17] == 60)
}

@Test func loadsEffectsAndTrim() throws {
  let engine = Engine(sampleRate: 48000), patch = try #require(Patch.shipped.first { $0.name == "Deep Sea Echo" })
  engine.load(patch)
  #expect(engine[.named("scannerTrim")] == 9)
  let diffusion = Parameter.named("diffusionEffect"), sliders = Parameter.named("diffusionParams")
  #expect(diffusion.choices[Int(engine[diffusion])] == "space")
  #expect(sliders.effect == diffusion)
  #expect(sliders.slider(4, of: 3)?.key == "predelay")
  #expect((0..<5).map { engine[sliders, $0] } == [1, 0.95, 0.3, 0.9, 0.5])
  // A slider a patch doesn't give is where the web has it; an effect it doesn't name is none.
  engine.load(Patch(name: "Bare", fields: ["characterEffect": "drive", "characterParams": ["drive": 0.2]]))
  #expect((0..<3).map { engine[.named("characterParams"), $0] } == [0.2, 0.7, 1])
  #expect(engine[diffusion] == 0 && engine[.named("scannerTrim")] == 0)
}

@Test func saysWhatIsWrongWithAFormula() {
  let engine = Engine(sampleRate: 48000)
  #expect(throws: Engine.FormulaError(why: "Write Math.sin in place of “sin”")) { try engine.setFormula("sin(t)", for: .x) }
}

@Test func namesNotes() {
  #expect(Note.name(hertz: 440) == "A4")
  #expect(Note.name(hertz: 261.63) == "C4")
  #expect(Note.name(hertz: 30.87) == "B0")
}

/// On and off again leaves a patch as it was, whatever it follows itself; and the app's own traits are saved.
@Test func hearsEdgesAndTexture() throws {
  let engine = Engine(sampleRate: 48000), cutoff = Parameter.named("voiceMappings.cutoff"), pitch = Parameter.named("voiceMappings.frequency")
  func trait(_ p: Parameter, _ voice: Int) -> String { p.choices[Int(engine[p, voice])] }
  for patch in Patch.web {
    engine.load(patch)
    #expect(!engine.hearsSurface)
    engine.hearSurface(true, else: patch)
    #expect(engine.hearsSurface && trait(cutoff, 15) == "edges" && engine[pitch, 3] == Engine.given(pitch, 3, by: patch.fields), "\(patch.name)")
    engine.hearSurface(false, else: patch)
    #expect(!engine.isMoved(from: patch), "\(patch.name) is not as it was")
  }
  let first = try #require(Patch.shipped.first)
  engine.load(first)
  engine.hearSurface(true, else: first)
  let sent = PatchFile(engine.sound(of: first))
  for file in [try PatchFile(data: sent.data()), try PatchFile(link: #require(sent.link()).absoluteString)] {
    engine.load(first)
    engine.load(file.patch)
    #expect(file.leftOut == 0 && engine.hearsSurface)
    engine.hearSurface(false, else: file.patch)
    #expect(!engine.hearsSurface && trait(cutoff, 0) == "lightness", "a patch saved with them can go back")
  }
}

/// A bright square on its way across a dark picture plays the points it comes by, and a film where nothing moves plays none.
@Test func whatMovesPlays() throws {
  func frame(_ left: Int) -> Pixels {
    var rgba = [UInt8](repeating: 40, count: 320 * 180 * 4)
    for y in 70..<110 { for x in 0..<320 where x >= left && x < left + 40 { for c in 0..<3 { rgba[(y * 320 + x) * 4 + c] = 230 } } }
    return Pixels(width: 320, height: 180, rgba: rgba)
  }
  func heard(moving: Bool) throws -> Set<Int> {
    let engine = Engine(sampleRate: 48000), patch = try #require(Patch.shipped.first)
    engine.load(patch)
    engine[.named("playOnMotion")] = 1
    try engine.setFormula("w * (i + 0.5) / 16", for: .x)
    try engine.setFormula("i < 8 ? h / 2 : h * 0.9", for: .y)
    engine.setPlaying(true)
    var played: Set<Int> = []
    for k in 0..<60 {
      engine.setFrame(frame(moving ? k * 8 - 40 : 60), at: Double(k) / 30)
      _ = render(engine, seconds: 1.0 / 30)
      for point in engine.points() where point.hertz != nil { played.insert(point.id) }
    }
    return played
  }
  #expect(try heard(moving: true) == Set(0..<8))
  #expect(try heard(moving: false).isEmpty)
}

/// On a video the legend says that motion sets the loudness; on a photo, where the switch does nothing, what it said before.
@Test func theLegendTellsOfMotion() throws {
  let engine = Engine(sampleRate: 48000)
  engine.load(try #require(Patch.shipped.first { $0.name == "Passers-By" }))
  #expect(engine.legend(isLive: true).loud == "What moves plays, and more of it is louder")
  #expect(engine.legend().loud != engine.legend(isLive: true).loud && engine.legend().pitch == engine.legend(isLive: true).pitch)
  engine[.named("playOnMotion")] = 0
  #expect(engine.legend(isLive: true) == engine.legend())
}
