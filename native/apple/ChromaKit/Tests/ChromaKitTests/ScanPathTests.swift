import Foundation
import Testing
@testable import ChromaKit

/// The named scan paths, the maker and the paths a person saves (2.86).
@Suite struct ScanPathTests {
  /// Where a path's points are over six minutes, and how much of it is outside the picture. `points` goes up to
  /// 15.5 as with 32 points: the trail only has whole ones, so the halves are written into the formula.
  private func outside(_ formulas: [String]) -> Double {
    var out = 0, all = 0
    for half in ["i", "(i + 0.5)"] {
      let shifted = formulas.map { $0.replacing(#/\bi\b/#, with: half) }
      for row in ScanPath.trail(shifted, moments: 1200, apart: 0.31, until: 372) {
        for place in row { all += 1; if !(place.x >= -1e-9 && place.x <= 1 + 1e-9 && place.y >= -1e-9 && place.y <= 1 + 1e-9) { out += 1 } }
      }
    }
    return all == 0 ? 1 : Double(out) / Double(all)
  }
  /// How far a path's points get from where they were, in parts of the picture.
  private func moves(_ formulas: [String]) -> Double {
    let trail = ScanPath.trail(formulas)
    guard let first = trail.first else { return 0 }
    return trail.map { row in zip(row, first).map { hypot($0.x - $1.x, $0.y - $1.y) }.max()! }.max()!
  }

  @Test func areAllThereUnderAHeading() {
    let own = ScanPath.read("app-scan-paths"), web = ScanPath.read("scan-paths")
    #expect(own.count == 16 && web.count == 40)
    #expect(Set(ScanPath.shipped.map(\.name)).count == 56)
    #expect(ScanPath.grouped().map(\.kind) == ScanPath.kinds)
    #expect(ScanPath.grouped().reduce(0) { $0 + $1.paths.count } == 56)
    #expect(ScanPath.few.count == 10)
    for path in ScanPath.shipped { #expect(!path.about.isEmpty && path.about.count <= 110, "\(path.name)") }
  }

  @Test func stayInThePictureAndMove() {
    for path in ScanPath.read("app-scan-paths") {
      #expect(outside(path.formulas) == 0, "\(path.name)")
      #expect(moves(path.formulas) > 0.05, "\(path.name)")
    }
    // The web's may cross the edge for a moment; the three drawn for a larger picture were 18 to 51 % outside.
    for path in ScanPath.read("scan-paths") { #expect(outside(path.formulas) < 0.12, "\(path.name)") }
  }

  @Test func areKnownByTheirFormulas() {
    for path in ScanPath.shipped { #expect(ScanPath.playing(path.formulas) == path) }
    #expect(ScanPath.playing(["w/2", "h/2"]) == nil)
    let patches = Patch.shipped.map { patch in ["formulaX", "formulaY"].compactMap { patch.fields[$0] as? String } }.filter { $0.count == 2 }
    let named = patches.filter { ScanPath.playing($0) != nil }.count
    print("\(named) of \(patches.count) patches play a path with a name")
  }

  @Test func aBadFormulaHasNoTrail() {
    #expect(ScanPath.trail(["w/", "h/2"]).isEmpty)
    #expect(ScanPath.trail(["w/2"]).isEmpty)
    let trail = ScanPath.trail(["(i / n) * w", "h * 0.25"], points: 16, moments: 3)
    #expect(trail.count == 3 && trail[2][4] == CGPoint(x: 0.25, y: 0.25))
  }

  @Test func readsEquationsAsPeopleWriteThem() {
    #expect(ScanPath.spelled("w/2 + cos(t + i)*w*0.4") == "w/2 + Math.cos(t + i)*w*0.4")
    #expect(ScanPath.spelled("sin(2*pi*t)") == "Math.sin(2*Math.PI*t)")
    for name in ["sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh", "exp", "expm1", "log", "log1p", "log2", "log10", "sqrt", "cbrt", "abs", "sign", "floor", "ceil", "round", "trunc", "min", "max", "hypot"] {
      let call = "\(name)(\(name == "atanh" ? 0.5 : 1))" // atanh(1) is infinite, which is no place
      #expect(ScanPath.trail([call, "h/2"]).isEmpty, "\(name) is read without help")
      #expect(!ScanPath.trail([ScanPath.spelled(call), "h/2"]).isEmpty, "\(name)")
    }
    #expect(!ScanPath.trail([ScanPath.spelled("pow(t, 2) + atan2(1, 2) + random()"), "h/2"]).isEmpty)
    // What is right already stays, or every built-in path would change as it is touched.
    for path in ScanPath.shipped { #expect(path.formulas.map(ScanPath.spelled) == path.formulas) }
  }

  @Test func theMakerStaysInThePicture() {
    var made = 0
    for shape in PathMaker.Shape.allCases {
      for detail in (shape.detail?.range).map(Array.init) ?? [1] {
        for (wobble, spread, backwards) in [(0.0, 1.0, false), (1, 1, true), (0.5, 0, false), (0.3, 0.37, true)] {
          var maker = PathMaker()
          (maker.shape, maker.width, maker.height, maker.detail) = (shape, 1, 1, detail)
          (maker.wobble, maker.spread, maker.backwards) = (wobble, spread, backwards)
          #expect(outside(maker.formulas) == 0, "\(maker)")
          made += 1
        }
      }
    }
    print("\(made) made paths, none outside")
  }

  @Test func everySliderOfTheMakerDoesSomething() {
    for shape in PathMaker.Shape.allCases {
      var start = PathMaker()
      start.shape = shape
      if let range = shape.detail?.range { start.detail = range.lowerBound }
      let before = ScanPath.trail(start.formulas)
      #expect(moves(start.formulas) > 0.02, "\(shape)")
      let changes: [(String, (inout PathMaker) -> Void)] = [("width", { $0.width = 0.4 }), ("height", { $0.height = 0.4 }), ("spread", { $0.spread = 0.3 }), ("wobble", { $0.wobble = 0.6 }), ("backwards", { $0.backwards = true })]
        + (shape.detail == nil ? [] : [("detail", { $0.detail += 1 })])
      for (what, change) in changes {
        var maker = start
        change(&maker)
        var gap = 0.0 // in small steps: as one expression, Xcode's compiler gave it up
        for (was, now) in zip(before, ScanPath.trail(maker.formulas)) {
          for (a, b) in zip(was, now) { gap = max(gap, hypot(Double(a.x - b.x), Double(a.y - b.y))) }
        }
        #expect(gap > 0.02, "\(shape) \(what)")
      }
    }
    // Numbers out of a file from elsewhere.
    var wild = PathMaker()
    (wild.width, wild.height, wild.detail, wild.wobble, wild.spread) = (.nan, 90, -4, -.infinity, 7)
    for shape in PathMaker.Shape.allCases { wild.shape = shape; #expect(outside(wild.formulas) == 0) }
  }

  @Test func aStarHasItsTips() {
    for tips in 3...11 {
      var maker = PathMaker()
      (maker.shape, maker.detail, maker.width, maker.height) = (.star, tips, 1, 1)
      // Turned by one tip the star lies on itself, so its far points are `tips` places.
      let trail = ScanPath.trail(maker.formulas, points: 1, moments: 6000, apart: 2 * .pi / 0.3 / 6000, until: 2 * .pi / 0.3).map { $0[0] }
      let far = trail.map { hypot($0.x - 0.5, $0.y - 0.5) }
      let peaks = far.indices.filter { far[$0] > 0.495 && far[$0] >= far[($0 + 1) % far.count] && far[$0] > far[($0 + far.count - 1) % far.count] }
      #expect(peaks.count == tips, "\(tips) tips, \(peaks.count) found")
    }
  }

  @Test func areSavedUnderAName() throws {
    var shelf = PathShelf()
    let maker = PathMaker()
    #expect(shelf.nextName == "My path 1")
    let saved = shelf.save(maker.formulas, as: "  ", maker: maker), first = try #require(saved)
    #expect(first.name == "My path 1" && first.maker == maker && shelf.nextName == "My path 2")
    shelf.save(["w/2", "h/2"], as: "Middle", maker: maker)
    #expect(shelf.paths.map(\.name) == ["Middle", "My path 1"] && shelf.paths[0].maker == nil)
    shelf.save(["w/3", "h/2"], as: "My path 1")
    #expect(shelf.paths.map(\.name) == ["My path 1", "Middle"] && shelf.paths[0].x == "w/3")
    #expect(ScanPath.playing(["w/2", "h/2"], among: shelf.paths)?.name == "Middle")
    #expect(ScanPath.grouped(shelf.paths).first?.kind == "Yours")
    #expect(PathShelf(data: shelf.data()) == shelf)
    shelf.delete(shelf.paths[0])
    #expect(shelf.paths.map(\.name) == ["Middle"])
    while !shelf.isFull { shelf.save(["w/2", "h/2"], as: "") }
    let more = shelf.save(["w/2", "h/2"], as: "One more"), over = shelf.save(["w/4", "h/2"], as: "Middle")
    #expect(more == nil && over != nil)
    #expect(shelf.paths.count == PathShelf.most)
  }

  @Test func readsAFileWithCare() {
    let text = #"[{"name":"Good","about":"","kind":"Yours","x":"w/2","y":"h/2"},{"name":"Bad","about":"","kind":"Yours","x":"w/","y":"h/2"},7,{"name":"Half"}]"#
    #expect(PathShelf(data: Data(text.utf8)).paths.map(\.name) == ["Good"])
    #expect(PathShelf(data: Data("no".utf8)).paths.isEmpty)
  }
}
