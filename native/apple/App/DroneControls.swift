import ChromaKit
import SwiftUI

/// The drone: four voices that hold their notes under the scanner's, with an LFO and effects of
/// their own.
struct DroneControls: View {
  @Environment(Synth.self) private var synth
  @State private var voice = 0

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
    RackVoices(of: "droneVoices", rack: "droneRack", id: "drone")
    Section("Voices") {
      LabeledContent("Voice") {
        Picker("Voice", selection: $voice) { ForEach(0..<4, id: \.self) { Text("\($0 + 1)").tag($0) } }
          .pickerStyle(.segmented).labelsHidden().frame(maxWidth: 200)
      }
      WaveMenu("droneVoices", voice, id: "drone")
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
}
