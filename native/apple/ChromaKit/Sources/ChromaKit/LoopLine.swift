import Foundation

/// A video laid out so that it goes round without a jump: from its start to the loop's end, then the loop again and
/// again, then what comes after the loop. A jump makes the player gather the sound anew, and the video stood for 0.3 s.
///
/// A place is a moment of the file; a moment of the line is what the player counts.
struct LoopLine: Equatable, Sendable {
  /// Moments are whole ticks, so that hundreds of rounds add up exactly.
  static let ticks = 90000
  /// As it was asked for.
  let loop: ClosedRange<Double>
  private let first: Int, end: Int, length: Int
  /// How often the loop comes again. None when the line is the file itself.
  let rounds: Int

  /// At most four hours or 300 rounds. At their end the video jumps once.
  init(_ loop: ClosedRange<Double>, of length: Double) {
    self.init(loop, of: length, rounds: min(300, Int((4 * 3600 / max(0.01, loop.upperBound - loop.lowerBound)).rounded(.up))))
  }
  init(_ loop: ClosedRange<Double>, of length: Double, rounds: Int) {
    func whole(_ seconds: Double) -> Int { Int((seconds * Double(Self.ticks)).rounded()) }
    self.loop = loop
    self.length = whole(length)
    end = min(whole(loop.upperBound), self.length)
    first = min(max(0, whole(loop.lowerBound)), end)
    self.rounds = end > first ? rounds : 0
  }

  /// The pieces of the file in their order, in ticks.
  var pieces: [Range<Int>] {
    ([0..<end] + Array(repeating: first..<end, count: rounds) + [end..<length]).filter { !$0.isEmpty }
  }
  private var lastEnd: Int { end + rounds * (end - first) }
  /// The moment at which the last round is over.
  var over: Double { Double(lastEnd) / Double(Self.ticks) }

  func moment(of place: Double) -> Double {
    let end = Double(self.end) / Double(Self.ticks)
    return place < end ? place : over + place - end // the loop's end itself is not its start
  }
  func place(at moment: Double) -> Double {
    let end = Double(self.end) / Double(Self.ticks), first = Double(self.first) / Double(Self.ticks)
    if moment < end || rounds == 0 { return moment }
    return moment < over ? first + (moment - end).truncatingRemainder(dividingBy: end - first) : end + moment - over
  }
}
