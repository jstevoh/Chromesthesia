import Testing
@testable import ChromaKit

@Test func aLineGoesRoundAndKeepsEveryPlace() {
  let line = LoopLine(0.5...2, of: 3, rounds: 4), ticks = Double(LoopLine.ticks)
  #expect(line.pieces.map { [Double($0.lowerBound) / ticks, Double($0.upperBound) / ticks] } == [[0, 2], [0.5, 2], [0.5, 2], [0.5, 2], [0.5, 2], [2, 3]])
  #expect(line.over == 8)
  // Each moment shows what its piece holds.
  var from = 0
  for piece in line.pieces {
    for k in stride(from: 0, to: piece.count, by: 1000) {
      let place = line.place(at: Double(from + k) / ticks), due = Double(piece.lowerBound + k) / ticks
      #expect(abs(place - due) < 1e-6, "\(place) at \(from + k), not \(due)")
    }
    from += piece.count
  }
  // Every place of the file can be gone to, also after the loop.
  for place in stride(from: 0, to: 3, by: 0.01) { #expect(abs(line.place(at: line.moment(of: place)) - place) < 1e-6) }
}

@Test func aLineIsLongButNotEndless() {
  #expect(LoopLine(0...0.25, of: 60).rounds == 300)
  #expect(LoopLine(0...3600, of: 3600).rounds == 4)
  // 300 rounds of an odd length add up to the tick.
  let odd = LoopLine(0.1...2.4003, of: 3)
  #expect(abs(odd.over - 2.4003 - 300 * 2.3003) < 300.0 / Double(LoopLine.ticks))
  #expect(odd.pieces.reduce(0) { $0 + $1.count } == Int((odd.over * Double(LoopLine.ticks)).rounded()) + 3 * LoopLine.ticks - 216027)
  // The file itself, when nothing can be laid out.
  let plain = LoopLine(1...2, of: 3, rounds: 0)
  #expect(plain.over == 2 && plain.place(at: 2.5) == 2.5 && plain.moment(of: 2.5) == 2.5)
}
