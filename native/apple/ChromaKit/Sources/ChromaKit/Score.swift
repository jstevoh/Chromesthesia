import Foundation

/// Score mode's words for its numbers.
public enum Score {
  /// How long one sweep over the picture takes, as the engine plays it (native/core/src/score.cpp): on
  /// the beat it is the nearest 1, 2, 4, 8... beats.
  public static func sweep(_ seconds: Double, bpm: Double, onTheBeat: Bool) -> String {
    guard onTheBeat, bpm > 0, seconds > 0 else { return String(format: seconds < 10 ? "%.1f s" : "%.0f s", seconds) }
    let beats = exp2(max(0, log2(seconds * bpm / 60).rounded()))
    return beats == 1 ? "1 beat" : "\(Int(beats)) beats"
  }
}
