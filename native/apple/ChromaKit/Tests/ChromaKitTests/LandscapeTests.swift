import Foundation
import Testing
@testable import ChromaKit

/// Every number of the engine that a patch has, as text.
private func numbers(_ engine: Engine) -> [String] {
  Parameter.all.filter { !Engine.unsavedKeys.contains($0.key) }.flatMap { p in (0..<p.count).map { "\(p.key) \($0) \(Float(engine[p, $0]))" } }
}

@Test func aPatchOfTheAppsOwnComesBackFromAFileAndALink() throws {
  #expect(Patch.own.count >= 3 && Patch.shipped.count == Patch.web.count + Patch.own.count)
  let engine = Engine(sampleRate: 48000)
  for patch in Patch.own {
    engine.load(patch)
    #expect(engine.mode != "points" && engine.mode == patch.fields["soundMode"] as? String && !engine.isMoved(from: patch), "\(patch.name)")
    engine[.named("landscapeReach")] = 0.61
    let played = numbers(engine), sent = PatchFile(engine.sound(of: patch))
    for file in [try PatchFile(data: sent.data()), try PatchFile(link: #require(sent.link()).absoluteString)] {
      let other = Engine(sampleRate: 48000)
      other.load(file.patch)
      #expect(numbers(other) == played && file.leftOut == 0, "\(patch.name)")
      // Its own dB are found by its name, so that it stays as loud.
      #expect(file.patch.trim == patch.trim, "\(patch.name)")
    }
  }
}

@Test func aPatchWithoutAModePlaysItsPoints() throws {
  let engine = Engine(sampleRate: 48000), first = try #require(Patch.web.first)
  engine.load(try #require(Patch.own.first))
  engine.load(first)
  #expect(engine.mode == "points" && engine[.named("landscapeReach")] == 0.35)
  // And is saved as before: the web would tell people that settings were left out.
  #expect(Engine.ownKeys.isDisjoint(with: engine.sound(of: first).fields.keys))
  #expect(Engine.ownKeys.isSuperset(of: ["soundMode", "landscapeReach", "landscapeSmooth"]))
}

/// The app opens in the mode it was left in, whichever one its patch has.
@Test func theAppOpensInTheModeItWasLeftIn() throws {
  let engine = Engine(sampleRate: 48000), next = Engine(sampleRate: 48000)
  for (patch, mode) in [(try #require(Patch.web.first), "landscape"), (try #require(Patch.own.first), "points")] {
    engine.load(patch)
    engine[.named("soundMode")] = mode == "landscape" ? 1 : 0
    let last = try #require(LastSound(data: LastSound(patch: patch, sound: engine.sound(of: patch), device: engine.device).data()))
    next.load(last.sound)
    #expect(next.mode == mode && next.isMoved(from: last.patch), "\(patch.name)")
  }
}

@Test func aStrangersModeIsReadWithCare() throws {
  func read(_ data: String) throws -> PatchFile { try PatchFile(data: Data(#"{"app":"chromesthesia","version":1,"name":"x","data":\#(data)}"#.utf8)) }
  for bad in [#""soundMode":"teapot""#, #""soundMode":1"#, #""soundMode":null"#, #""landscapeReach":"far""#, #""landscapeReach":true"#, #""landscapeSmooth":[1]"#, #""scannerTrim":60"#] {
    let file = try read(#"{"bpm":90,\#(bad)}"#)
    #expect(file.leftOut == 1 && Array(file.fields.keys) == ["bpm"], "\(bad)")
  }
  let engine = Engine(sampleRate: 48000)
  engine.load(try read(#"{"soundMode":"landscape","landscapeReach":1e9}"#).patch)
  #expect(engine.mode == "landscape" && engine[.named("landscapeReach")] == 1)
}

@Test func aPointsLoopIsWhereItPlays() throws {
  let engine = Engine(sampleRate: 48000), w = 64, h = 36
  engine.setPicture(Pixels(width: w, height: h, rgba: (0..<w * h).flatMap { i in [UInt8](repeating: UInt8(100 + 2 * (i % w)), count: 4) }))
  engine.load(Patch(name: "x", fields: ["soundMode": "landscape", "landscapeReach": 0.5, "formulaX": "w/2 + Math.cos(t) * w*0.4", "formulaY": "h/2 + Math.sin(t) * h*0.4", "scanSpeed": 0]))
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 4800), right = left
  for _ in 0..<5 { engine.render(left: &left, right: &right, frames: left.count) }
  #expect(left.contains { abs($0) > 0.01 })
  let point = try #require(engine.points().first)
  // Half as large as the path, through the point: from 0.5 to 0.9 across, and 0.3 to 0.7 down.
  let across = point.loop.map(\.x), down = point.loop.map(\.y)
  #expect(point.loop.count == 128 && abs(point.x - 0.9) < 0.001)
  #expect(try abs(#require(across.min()) - 0.5) < 0.002 && abs(#require(across.max()) - 0.9) < 0.002)
  #expect(try abs(#require(down.min()) - 0.3) < 0.002 && abs(#require(down.max()) - 0.7) < 0.002)
  engine[.named("soundMode")] = 0
  #expect(engine.points().allSatisfy { $0.loop.isEmpty })
}

@Test func aLoopIsDrawnUnderThePointsWithAGapWhereItJumps() throws {
  var art = PointArt(), style = PointStyle()
  let space = CGSize(width: 400, height: 200)
  func lines(_ loop: [SIMD2<Double>]) -> [PointArt.Mark] {
    art = PointArt()
    let point = ScanPoint(id: 0, x: 0.5, y: 0.5, hertz: 440, loop: loop), plain = ScanPoint(id: 0, x: 0.5, y: 0.5, hertz: 440)
    let all = art.marks([point], in: space, at: 0, style)
    art = PointArt()
    let without = art.marks([plain], in: space, at: 0, style)
    #expect(Array(all.suffix(without.count)) == without, "the loop changes or covers the point")
    return Array(all.dropLast(without.count))
  }
  let round = lines([SIMD2(0.4, 0.4), SIMD2(0.6, 0.4), SIMD2(0.5, 0.6)])
  #expect(round.map(\.colour) == [.black, .white])
  #expect(round.map(\.shape) == [3.5, 1.25].map { .line([CGPoint(x: 200, y: 120), CGPoint(x: 160, y: 80), CGPoint(x: 240, y: 80), CGPoint(x: 200, y: 120)], width: $0) })
  // A line across the picture that starts again at its left is not drawn back.
  let across = lines((0...9).map { SIMD2(0.05 + 0.1 * Double($0), 0.5) })
  #expect(across.count == 2 && across.allSatisfy { if case .line(let at, _) = $0.shape { at.first?.x == 20 && at.count == 10 } else { false } })
  #expect(lines([]).isEmpty)
  style.points = false
  #expect(lines([SIMD2(0.4, 0.4), SIMD2(0.6, 0.4)]).isEmpty)
}
