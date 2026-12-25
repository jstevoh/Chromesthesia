import Foundation

/// One of the four places in the chain of effects, with the menu of what can stand in it. The
/// words are the web's (scripts/native/resources.mjs), the order is the engine's.
public struct EffectSlot: Identifiable, Decodable, Sendable {
  public struct Effect: Identifiable, Decodable, Sendable {
    public let id, name, about: String
    /// The names of its sliders.
    public let sliders: [String]
  }
  public let id, name: String
  /// By the number the engine knows each by; the first is none.
  public let effects: [Effect]

  /// The parameter that chooses the effect, and the one that holds its sliders.
  public var chooser: Parameter { .named(id + "Effect") }
  public var sliders: Parameter { .named(id + "Params") }

  /// The scanner's, in the order the sound passes them.
  public static let all: [EffectSlot] = {
    guard let url = Bundle.module.url(forResource: "effects", withExtension: "json"), let data = try? Data(contentsOf: url) else { return [] }
    return (try? JSONDecoder().decode([EffectSlot].self, from: data)) ?? []
  }()
  /// The drone's own, with the same menus.
  public static let drone = all.map { EffectSlot(id: "drone" + $0.name, name: $0.name, effects: $0.effects) }
  /// The drone sequencer's.
  public static let sequencer = all.map { EffectSlot(id: "seq" + $0.name, name: $0.name, effects: $0.effects) }
}

extension Engine {
  /// Puts another effect in a slot, its sliders where they usually are, as the web does. The one
  /// that is there already keeps its own.
  public func choose(_ effect: Int, in slot: EffectSlot) {
    let chooser = slot.chooser, sliders = slot.sliders
    guard Int(self[chooser]) != effect else { return }
    together {
      self[chooser] = Double(effect)
      for nth in 0..<sliders.count { self[sliders, nth] = sliders.slider(nth, of: effect)?.usual ?? sliders.usual }
    }
  }
}
