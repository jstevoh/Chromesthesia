import ChromaKit
import SwiftUI

/// The waves that a voice of the drone or of its sequencer can have, by their names in a patch.
@MainActor
private struct Waves {
  /// The Rack's instruments, and what each one's Timbre dial does (src/components/RackPanel.tsx).
  static let instruments = ["fold": "Folds", "ladder": "Resonance", "string": "Pick", "bell": "Metal"]
  static let plain = ["sine", "triangle", "square", "sawtooth"]

  let synth: Synth, key: String
  private var choices: [String] { Parameter.named(key).choices }
  var rack: [String] { choices.filter { Self.instruments[$0] != nil } }
  func now(_ voice: Int) -> String { choices[Int(synth.binding(key, voice).wrappedValue)] }
  /// The wave of one voice, or of all of them.
  func set(_ name: String, _ voice: Int? = nil) {
    if let nth = choices.firstIndex(of: name) { synth.binding(key, voice).wrappedValue = Double(nth) }
  }
  static func word(_ name: String) -> String { name == "auto" ? "Noise" : name.capitalized }
}

/// The four waves of the web's menu and the Rack's instruments. A patch may have another.
struct WaveMenu: View {
  @Environment(Synth.self) private var synth
  let voices: String, voice: Int, id: String, more: [String]
  init(_ voices: String, _ voice: Int, id: String, and more: [String] = []) { self.voices = voices; self.voice = voice; self.id = id; self.more = more }

  var body: some View {
    let waves = Waves(synth: synth, key: "\(voices).type"), now = waves.now(voice), plain = Waves.plain + more
    Picker("Wave", selection: Binding { now } set: { waves.set($0, voice) }) {
      ForEach(plain, id: \.self) { Text(Waves.word($0)).tag($0) }
      if !(plain + waves.rack).contains(now) { Text(Waves.word(now)).tag(now) }
      Section("Rack") { ForEach(waves.rack, id: \.self) { Text(Waves.word($0)).tag($0) } }
    }
    .tint(.lilac).accessibilityIdentifier("\(id)-wave")
  }
}

/// One instrument for all four voices, and the dials of every voice that plays one.
struct RackVoices: View {
  @Environment(Synth.self) private var synth
  let voices: String, rack: String, id: String
  init(of voices: String, rack: String, id: String) { self.voices = voices; self.rack = rack; self.id = id }

  var body: some View {
    let waves = Waves(synth: synth, key: "\(voices).type")
    let used = Set((0..<4).map { waves.now($0) }), played = used.filter { Waves.instruments[$0] != nil }
    // "sine" is what the Classic voices go back to, and "" is some of each.
    let now = played.isEmpty ? "sine" : used.count == 1 ? used.first ?? "" : ""
    let timbre = played.count == 1 ? played.first.flatMap { Waves.instruments[$0] } ?? "Timbre" : "Timbre"
    Section("Rack voices") {
      Picker("All four play", selection: Binding { now } set: { waves.set($0) }) {
        if now.isEmpty { Text("Mixed").tag("") }
        Text("Classic").tag("sine")
        ForEach(waves.rack, id: \.self) { Text(Waves.word($0)).tag($0) }
      }
      .tint(.lilac).accessibilityIdentifier("\(id)-instrument")
      if !played.isEmpty {
        Dial(timbre, "\(rack).timbre", 0...1, .percent)
        Dial("Tone", "\(rack).tone", 0...1, .percent)
        Dial("Decay", "\(rack).decay", 0...1, .percent)
        // The drone holds its notes, so only the sequencer has this.
        if rack == "seqRack" { Dial("Hold", "seqRack.hold", 0...1, .percent) }
        Dial("Body", "\(rack).body", 0...1, .percent)
        Dial("Drift", "\(rack).drift", 0...1, .percent)
        Dial("Space", "\(rack).space", 0...1, .percent)
        Dial("Size", "\(rack).size", 0...1, .percent)
        Dial("Shimmer", "\(rack).shimmer", 0...1, .percent)
        Dial("Echo", "\(rack).echo", 0...1, .percent)
        Dial("Echo time", "\(rack).echoTime", 0.05...1.5, .seconds)
        Dial("Repeats", "\(rack).echoFeedback", 0...0.9, .percent)
      }
    }
  }
}
