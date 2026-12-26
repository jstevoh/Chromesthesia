import AudioToolbox
import Synchronization

/// Apple's side hands a control's number back some 17 ms after the host set it, on the main thread, and now and then it is
/// not the last one but one from just before. Taken, it would undo the last: 4 in 137 rounds of quick numbers ended wrong,
/// and auval failed about once in 60 ("values are different since last set").
final class Echo: Sendable {
  private struct Came { let value: AUValue, at: UInt64 }
  private let came = Mutex<[AUParameterAddress: [Came]]>([:])
  static let window: UInt64 = 100_000_000 // ns

  /// Whether to leave `value` out. The host's own come on another thread; a host in this process that sets all on the main
  /// thread has none of those, so nothing of its is left out.
  func isOld(_ value: AUValue, of address: AUParameterAddress, onMain: Bool, at now: UInt64) -> Bool {
    came.withLock { came in
      let late = came[address, default: []].filter { now < $0.at + Self.window }
      if onMain { return late.last.map { $0.value != value } ?? false && late.contains { $0.value == value } }
      came[address] = late.suffix(15) + [Came(value: value, at: now)]
      return false
    }
  }
}
