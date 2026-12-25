import Foundation

/// Pads, keys and pedals that do something for the audience's picture (roadmap 2.71). Each is learned, none is
/// there at first: a keyboard must not turn a wall black by surprise. Only the Apple app has them, with its projector.
public struct StagePads: Sendable {
  public enum Action: String, CaseIterable, Codable, CodingKeyRepresentable, Sendable { case black, points, picture, patch }

  /// A note or a controller, on the channel it was learned from (0 to 15).
  public struct Pad: Codable, Hashable, Sendable {
    public let isNote: Bool, number, channel: Int
    public init(isNote: Bool, number: Int, channel: Int) { self.isNote = isNote; self.number = number; self.channel = channel }
  }
  public enum Answer: Equatable, Sendable {
    /// Not a pad's message: a knob's or a player's key.
    case notMine
    /// A pad's, with nothing to do: it was let go, or is still down.
    case nothing
    case learned(Pad)
    case act(Action)
  }

  public private(set) var pads: [Action: Pad]
  /// Takes the next pad pressed.
  public var learning: Action?
  private var down: Set<Pad> = []

  public init(pads: [Action: Pad] = [:]) { self.pads = pads }

  /// One pad, one action: it is taken from whatever had it. Without one the action is freed.
  public mutating func bind(_ action: Action, to pad: Pad?) {
    if let pad { free(pad) }
    pads[action] = pad
  }
  public mutating func free(_ pad: Pad) { pads = pads.filter { $0.value != pad } }

  /// A channel's message. Acts once when a pad goes down: a pedal sends much between its two ends, and half way is down.
  public mutating func hear(status: UInt8, _ a: UInt8, _ b: UInt8) -> Answer {
    let kind = status & 0xf0, isNote = kind == 0x90 || kind == 0x80
    guard isNote || (kind == 0xb0 && a < 120) else { return .notMine } // from 120 on they are the channel's own messages
    let pad = Pad(isNote: isNote, number: Int(a), channel: Int(status & 15)), isDown = isNote ? kind == 0x90 && b > 0 : b >= 64
    if let action = learning, isDown {
      bind(action, to: pad)
      learning = nil
      down.insert(pad) // this press only taught it
      return .learned(pad)
    }
    guard let action = pads.first(where: { $0.value == pad })?.key else { return .notMine }
    guard isDown else { down.remove(pad); return .nothing }
    return down.insert(pad).inserted ? .act(action) : .nothing
  }
}
