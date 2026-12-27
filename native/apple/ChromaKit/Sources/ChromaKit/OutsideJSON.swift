import Foundation

/// JSON that someone else may have written: a patch file, a link, a song of a host program, what iCloud holds.
/// Apple's reader and writer each end the app on something that is easy to make by hand, and neither can be
/// caught in Swift: on any but the main thread, objects 480 deep overflow the stack, and "-1e999" is read as
/// minus infinity, on which the writer throws in Objective-C. So the depth is counted first, and
/// whoever writes again what came from outside asks `canBeWritten`.
enum OutsideJSON {
  /// A patch is five deep. A background thread read 448 and crashed at 480 (macOS, 2026-12-26).
  static let deepest = 64

  /// nil for what isn't JSON, or is nested too deep.
  static func read(_ data: Data) -> Any? { isShallow(data) ? try? JSONSerialization.jsonObject(with: data) : nil }

  /// Whether the writer takes it: false for infinity and NaN, however deep inside.
  static func canBeWritten(_ value: Any) -> Bool { JSONSerialization.isValidJSONObject([value]) }

  /// Brackets inside of words don't count. The bytes are read as UTF-8, where a sign's byte is never part of
  /// another letter; the reader also takes UTF-16 and 32, but no bracket is written there without a zero byte.
  private static func isShallow(_ data: Data) -> Bool {
    var depth = 0, isWord = false, isEscaped = false
    for byte in data {
      if byte == 0 { return false }
      if isWord {
        if isEscaped { isEscaped = false } else if byte == UInt8(ascii: "\\") { isEscaped = true } else if byte == UInt8(ascii: "\"") { isWord = false }
        continue
      }
      switch byte {
      case UInt8(ascii: "\""): isWord = true
      case UInt8(ascii: "{"), UInt8(ascii: "["):
        depth += 1
        if depth > deepest { return false }
      case UInt8(ascii: "}"), UInt8(ascii: "]"): depth -= 1
      default: break
      }
    }
    return true
  }
}
