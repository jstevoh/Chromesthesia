import ChromaKit
import SwiftUI

/// The drone sequencer: sixteen steps in four voices, with instruments and effects of their own.
struct SequencerControls: View {
  @Environment(Synth.self) private var synth
  @State private var voice = 0
  @State private var step = 0

  var body: some View {
    let names = synth.voiceNames, isSynced = synth.toggle("droneSequencerSyncToGlobal")
    let place = voice * Parameter.steps + step, owner = "\(names[voice]), step \(step + 1)"
    let isOn = synth.binding("droneSequencerVoices.steps", place)
    Section("Sequencer") {
      Toggle("Sequencer", isOn: synth.toggle("isDroneSequencerEnabled")).accessibilityIdentifier("isDroneSequencerEnabled")
      Described("Preset", synth.sequence?.about) {
        Picker("Preset", selection: Binding { synth.sequence } set: { if let next = $0 { synth.play(next) } }) {
          if synth.sequence == nil { Text("None").tag(StepSequence?.none) }
          ForEach(StepSequence.shipped) { Text($0.name).tag(StepSequence?.some($0)) }
        }
        .accessibilityIdentifier("sequencer-preset")
      }
      Dial("Volume", "droneSequencerOverallVolume", 0...1, .percent)
    }
    Section("Steps") {
      StepGrid(voice: $voice, step: $step)
      Button("New random pattern", systemImage: "dice") { synth.shuffleSteps() }.foregroundStyle(Color.lilac).accessibilityIdentifier("shuffle")
    }
    Section(owner) {
      Toggle("On", isOn: Binding { isOn.wrappedValue >= 0.5 } set: { isOn.wrappedValue = $0 ? 1 : 0 }).accessibilityIdentifier("step-on")
      Dial("Note", "droneSequencerVoices.pitch", 24...96, .note, at: place, of: owner)
      Dial("Volume", "droneSequencerVoices.volume", 0...1, .percent, at: place, of: owner)
      Dial("Chance", "droneSequencerVoices.probability", 0...1, .percent, at: place, of: owner)
      Dial("Length", "droneSequencerVoices.duration", 0...1, .percent, at: place, of: owner)
      Button("Hear this step", systemImage: "speaker.wave.2") { synth.engine.playStep(step, voice: voice) }
        .foregroundStyle(synth.isPlaying ? Color.lilac : .secondary).disabled(!synth.isPlaying)
    }
    Section("Time") {
      Toggle("Keep the scan's tempo", isOn: isSynced)
      if isSynced.wrappedValue { Dial("Tempo", "bpm", 40...240, .beats) } else { Dial("Tempo", "droneSequencerBpm", 40...240, .beats) }
      Dial("Swing", "droneSequencerSwing", 0...0.5, .percent)
      Toggle("Keep to the patch's scale", isOn: synth.toggle("droneSequencerLinkToMatrix"))
    }
    Section {
      Toggle("Generative", isOn: synth.toggle("isSequencerGenerative"))
      Dial("Evolution", "sequencerMutationRate", 0...0.2, .percent)
    } footer: { Text("The steps change by themselves as they play.") }
    RackVoices(of: "droneSequencerVoices", rack: "seqRack", id: "sequencer")
    Section("Voices") {
      LabeledContent("Voice") {
        Picker("Voice", selection: $voice) { ForEach(0..<4, id: \.self) { Text(names[$0]).tag($0) } }.labelsHidden().tint(.lilac)
      }
      WaveMenu("droneSequencerVoices", voice, id: "sequencer", and: ["auto"])
      Dial("Volume", "droneSequencerMasterVolumes", 0...1, .percent, at: voice, of: names[voice])
      Dial("Attack", "droneSequencerVoices.adsr.attack", 0.01...1, .seconds, at: voice, of: names[voice])
      Dial("Decay", "droneSequencerVoices.adsr.decay", 0.01...1, .seconds, at: voice, of: names[voice])
      Dial("Sustain", "droneSequencerVoices.adsr.sustain", 0...1, .percent, at: voice, of: names[voice])
      Dial("Release", "droneSequencerVoices.adsr.release", 0.01...2, .seconds, at: voice, of: names[voice])
    }
    EffectSlots(EffectSlot.sequencer)
  }
}

/// Two rows of eight for each voice, as on the web. A tap switches a step on and chooses it, or
/// chooses one that is on; another tap switches that one off.
private struct StepGrid: View {
  @Environment(Synth.self) private var synth
  @Binding var voice: Int
  @Binding var step: Int
  /// The step that is playing.
  @State private var playing: Int?

  var body: some View {
    let isRunning = synth.isPlaying && synth.toggle("isDroneSequencerEnabled").wrappedValue
    VStack(alignment: .leading, spacing: 12) {
      ForEach(0..<4, id: \.self) { row in
        VStack(alignment: .leading, spacing: 5) {
          Text(synth.voiceNames[row]).font(.caption.weight(.semibold)).foregroundStyle(row == voice ? Color.lilac : .secondary)
          ForEach([0, 8], id: \.self) { first in
            HStack(spacing: 5) { ForEach(first..<(first + 8), id: \.self) { cell(row, $0) } }
          }
        }
      }
    }
    .padding(.vertical, 4)
    .task(id: isRunning) {
      playing = nil
      // Asked for, not told: the audio thread waits for nobody.
      while isRunning && !Task.isCancelled {
        if synth.engine.step != playing {
          playing = synth.engine.step
          if synth.toggle("isSequencerGenerative").wrappedValue { synth.followSteps() }
        }
        try? await Task.sleep(for: .milliseconds(15))
      }
    }
  }

  private func cell(_ row: Int, _ nth: Int) -> some View {
    let number = synth.binding("droneSequencerVoices.steps", row * Parameter.steps + nth), isOn = number.wrappedValue >= 0.5
    let isChosen = row == voice && nth == step, isPlaying = nth == playing
    let shape = RoundedRectangle(cornerRadius: 7)
    let resting = isPlaying ? 0.32 : nth % 4 == 0 ? 0.15 : 0.08, edge = isChosen ? 1 : isPlaying ? 0.6 : 0.2
    let colour: Color = isOn ? (isPlaying ? .lilac : .play) : .white.opacity(resting)
    return Button {
      if isOn && isChosen { number.wrappedValue = 0; return }
      number.wrappedValue = 1
      voice = row
      step = nth
      if synth.isPlaying { synth.engine.playStep(nth, voice: row) }
    } label: {
      shape.fill(colour)
        .overlay { shape.strokeBorder(.white.opacity(edge), lineWidth: isChosen ? 2 : 1) }
        .frame(maxWidth: .infinity).frame(height: 34).contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel("\(synth.voiceNames[row]), step \(nth + 1)")
    .accessibilityValue(isOn ? "On" : "Off")
    .accessibilityAddTraits(isChosen ? .isSelected : [])
    .accessibilityIdentifier("step.\(row).\(nth)")
  }
}
