import ChromaKit
import SwiftUI

/// The drone: four voices that hold their notes under the scanner's, with an LFO and effects of
/// their own.
struct DroneControls: View {
  @Environment(Synth.self) private var synth
  @State private var voice = 0

  /// The Rack's instruments, and what each one's Timbre dial does (src/components/RackPanel.tsx).
  private static let instruments = ["fold": "Folds", "ladder": "Resonance", "string": "Pick", "bell": "Metal"]
  private static let waves = Parameter.named("droneVoices.type").choices

  var body: some View {
    Section("Drone") {
      Toggle("Drone", isOn: synth.isDroneOn).accessibilityIdentifier("isDroneEnabled")
      Described("Preset", synth.drone?.about) {
        Picker("Preset", selection: Binding { synth.drone } set: { if let next = $0 { synth.play(next) } }) {
          if synth.drone == nil { Text("None").tag(Drone?.none) }
          Section("Presets") { drones(.preset) }
          Section("Scenes") { drones(.scene) }
        }
        .accessibilityIdentifier("drone-preset")
      }
      Dial("Volume", "droneMasterVolume", 0...1, .percent)
    }
    Section("Tone") {
      Dial("Cutoff", "droneFilterCutoff", 20...10000, .hertz, byEar: true)
      Dial("Resonance", "droneFilterResonance", 0.1...20, .plain)
      Dial("Voice spread", "droneSpread", 0...1, .percent)
      Dial("Saturation", "droneSaturation", 0...1, .percent)
      Dial("Reverb", "droneReverbSend", 0...1, .percent)
      Dial("Sub-harmonic", "droneSubAmount", 0...1, .percent)
    }
    Section("LFO") {
      Choice("Moves", "droneLfoTarget")
      Dial("Speed", "droneLfoFreq", 0.1...20, .said { String(format: "%.1f Hz", $0) })
      depth
    }
    rack
    Section("Voices") {
      LabeledContent("Voice") {
        Picker("Voice", selection: $voice) { ForEach(0..<4, id: \.self) { Text("\($0 + 1)").tag($0) } }
          .pickerStyle(.segmented).labelsHidden().frame(maxWidth: 200)
      }
      wave
      Dial("Frequency", "droneVoices.freq", 20...2000, .pitch, voice: voice, byEar: true)
      Dial("Detune", "droneVoices.detune", -50...50, .said { "\(Int($0.rounded())) ct" }, voice: voice)
      Dial("Volume", "droneVoices.volume", 0...1, .percent, voice: voice)
      Dial("Attack", "droneVoices.adsr.attack", 0.01...10, .seconds, voice: voice)
      Dial("Decay", "droneVoices.adsr.decay", 0.01...10, .seconds, voice: voice)
      Dial("Sustain", "droneVoices.adsr.sustain", 0...1, .percent, voice: voice)
      Dial("Release", "droneVoices.adsr.release", 0.01...10, .seconds, voice: voice)
    }
    EffectSlots(EffectSlot.drone)
  }

  private func drones(_ kind: Drone.Kind) -> some View {
    ForEach(Drone.shipped.filter { $0.kind == kind }) { Text($0.name).tag(Drone?.some($0)) }
  }

  /// In the units of what it moves, in the order of the engine's targets. The engine goes no
  /// further than the slider's end, so no more is shown.
  @ViewBuilder private var depth: some View {
    switch synth.choice("droneLfoTarget").wrappedValue {
    case 0: Dial("Depth", "droneLfoAmount", 0...2000, .said { "±\(Int(min(2000, $0).rounded())) Hz" })
    case 1: Dial("Depth", "droneLfoAmount", 0...1, .said { "±\(Int((min(1, $0) * 100).rounded())) %" })
    case 2: Dial("Depth", "droneLfoAmount", 0...1, .said { "\(Int((min(1, $0) * 100).rounded())) %" })
    case 3: Dial("Depth", "droneLfoAmount", 0...100, .said { "±\(Int(min(100, $0).rounded())) ct" })
    default: Dial("Depth", "droneLfoAmount", 0...10, .said { String(format: "±%.1f Q", min(10, $0)) })
    }
  }

  // MARK: Waves and instruments

  private func waveNow(_ voice: Int) -> String { Self.waves[Int(synth.binding("droneVoices.type", voice).wrappedValue)] }
  /// The wave of one voice, or of all of them, by its name.
  private func setWave(_ name: String, _ voice: Int? = nil) {
    if let nth = Self.waves.firstIndex(of: name) { synth.binding("droneVoices.type", voice).wrappedValue = Double(nth) }
  }
  /// The four waves of the web's menu and the Rack's instruments. A patch may have another.
  private var wave: some View {
    let now = waveNow(voice), plain = ["sine", "triangle", "square", "sawtooth"], rack = Self.waves.filter { Self.instruments[$0] != nil }
    return Picker("Wave", selection: Binding { now } set: { setWave($0, voice) }) {
      ForEach(plain, id: \.self) { Text($0.capitalized).tag($0) }
      if !(plain + rack).contains(now) { Text(now.capitalized).tag(now) }
      Section("Rack") { ForEach(rack, id: \.self) { Text($0.capitalized).tag($0) } }
    }
    .tint(.lilac).accessibilityIdentifier("drone-wave")
  }

  /// One instrument for all four voices, and the dials of every voice that plays one.
  private var rack: some View {
    let used = Set((0..<4).map { waveNow($0) }), played = used.filter { Self.instruments[$0] != nil }
    // "sine" is what the Classic voices go back to, and "" is some of each.
    let now = played.isEmpty ? "sine" : used.count == 1 ? used.first ?? "" : ""
    let timbre = played.count == 1 ? played.first.flatMap { Self.instruments[$0] } ?? "Timbre" : "Timbre"
    return Section("Rack voices") {
      Picker("All four play", selection: Binding { now } set: { setWave($0) }) {
        if now.isEmpty { Text("Mixed").tag("") }
        Text("Classic").tag("sine")
        ForEach(Self.waves.filter { Self.instruments[$0] != nil }, id: \.self) { Text($0.capitalized).tag($0) }
      }
      .tint(.lilac).accessibilityIdentifier("drone-instrument")
      if !played.isEmpty {
        Dial(timbre, "droneRack.timbre", 0...1, .percent)
        Dial("Tone", "droneRack.tone", 0...1, .percent)
        Dial("Decay", "droneRack.decay", 0...1, .percent)
        Dial("Body", "droneRack.body", 0...1, .percent)
        Dial("Drift", "droneRack.drift", 0...1, .percent)
        Dial("Space", "droneRack.space", 0...1, .percent)
        Dial("Size", "droneRack.size", 0...1, .percent)
        Dial("Shimmer", "droneRack.shimmer", 0...1, .percent)
        Dial("Echo", "droneRack.echo", 0...1, .percent)
        Dial("Echo time", "droneRack.echoTime", 0.05...1.5, .seconds)
        Dial("Repeats", "droneRack.echoFeedback", 0...0.9, .percent)
      }
    }
  }
}
