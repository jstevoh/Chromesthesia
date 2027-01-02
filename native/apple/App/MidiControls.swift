import ChromaKit
import SwiftUI

/// Where the notes go, what a keyboard does, and which knob moves what. The words are the web's
/// (src/components/MidiPanel.tsx), but for the other apps, which the web can't reach by itself.
struct MidiControls: View {
  @Environment(Midi.self) private var midi
  @Environment(Synth.self) private var synth

  var body: some View {
    @Bindable var midi = midi
    Section {
      Picker("Send notes to", selection: $midi.output) {
        Text("Nothing").tag(MIDIPorts.Output.none)
        Text("Other apps").tag(MIDIPorts.Output.apps)
        ForEach(midi.state.outputs, id: \.self) { Text($0).tag(MIDIPorts.Output.device($0)) }
        if case .device(let name) = midi.output, !midi.state.outputs.contains(name) { Text("\(name) (unplugged)").tag(midi.output) }
      }
      .tint(.lilac).accessibilityIdentifier("midi-output")
      if midi.output != .none {
        Picker("Channel", selection: $midi.channel) {
          Text("One per point").tag(Midi.Channel.each)
          ForEach(0..<16, id: \.self) { Text("\($0 + 1)").tag(Midi.Channel.one($0)) }
        }
        .tint(.lilac).accessibilityIdentifier("midi-channel")
        if midi.canSendClock { Toggle("Send the tempo", isOn: $midi.sendsClock).accessibilityIdentifier("midi-clock") }
      }
    } header: { Text("Notes out") } footer: { hint(outHint) }

    Section {
      Picker("Follow", selection: $midi.leader) {
        Text("Nobody").tag(MIDIPorts.Output.none)
        Text("Other apps").tag(MIDIPorts.Output.apps)
        ForEach(midi.state.inputs, id: \.self) { Text($0).tag(MIDIPorts.Output.device($0)) }
        if case .device(let name) = midi.leader, !midi.state.inputs.contains(name) { Text("\(name) (unplugged)").tag(midi.leader) }
      }
      .tint(.lilac).accessibilityIdentifier("midi-leader")
      if midi.leader != .none {
        TimelineView(.periodic(from: .now, by: 0.5)) { _ in
          LabeledContent("Its tempo", value: synth.engine.clockTempo.map { "\(Int($0.rounded())) BPM" } ?? "No clock yet").accessibilityIdentifier("midi-tempo")
        }
      }
    } header: { Text("Tempo") } footer: { hint(midi.leader == .none ? "Keep time with a synth, a drum machine or another app." : "It leads: its Start and Stop play and stop this app, and its tempo goes before the one set here.") }

    Section {
      Toggle("Keyboard sets the key", isOn: $midi.setsKey)
      if midi.setsKey, let key = midi.key { LabeledContent("Key", value: Note.names[key.root] + (key.scale.map { " \($0)" } ?? "")).accessibilityIdentifier("midi-key") }
    } header: { Text("Keyboard") } footer: { hint("One key is the root. Hold a chord for its scale.") }

    Section {
      ForEach(StagePads.Action.allCases, id: \.self) { action in
        Learner(name: action.name, title: "Pad for \(action.name)", has: midi.pad(for: action), isLearning: midi.isLearning(action), asking: "Press it", id: "pad-\(action.rawValue)", note: midi.note(on: action)) { midi.learn(action) } free: { midi.free(action) }
      }
    } header: { Text("On stage") } footer: { hint("For a projector or TV, by a pad, a key or a pedal. Press a button here, then the pad. That key no longer sets the key.") }
    .onDisappear { midi.stopLearning() }

    Section {
      ForEach(MIDITarget.all) { Knob(target: $0) }
      Button("Back to the usual knobs") { midi.useUsualKnobs() }.foregroundStyle(Color.lilac)
    } header: { Text("Knobs") } footer: { hint(inHint) }
    .onDisappear { midi.stopLearning() }
  }

  private func hint(_ text: String) -> some View { Text(text).font(.caption).foregroundStyle(.secondary) }

  private var outHint: String {
    if let trouble = midi.state.trouble { return trouble }
    return switch (midi.output, midi.channel) {
    case (.none, _): "Each scan point plays its note, on a synth or in another app."
    case (_, .each): "Sixteen channels, for the first 16 points, with pitch bend (2 semitones) between the notes. Channel 10 is often drums."
    case (.apps, _): "In the other app, choose Chromesthesia as the MIDI input. With the volume at 0, only the other app is heard."
    default: "Rounded to the nearest note. With the volume at 0, the notes go on."
    }
  }
  private var inHint: String {
    let inputs = midi.state.inputs
    return (inputs.isEmpty ? "No controller found. Plug one in and it works at once. " : "Listening to \(inputs.formatted(.list(type: .and))). ") + "To choose a knob for a control, press its button, then move the knob."
  }
}

private extension StagePads.Action {
  var name: String {
    switch self {
    case .black: "Black on the screen"
    case .points: "Points on the screen"
    case .picture: "Next picture"
    case .patch: "Next sound"
    }
  }
}

private struct Knob: View {
  @Environment(Midi.self) private var midi
  let target: MIDITarget

  var body: some View {
    Learner(name: target.name, title: "Knob for \(target.name)", has: midi.knob(for: target).map { "CC \($0)" }, isLearning: midi.isLearning(target), asking: "Move it", id: "knob-\(target.id)", note: midi.note(on: target)) { midi.learn(target) } free: { midi.free(target) }
  }
}

/// A line with what moves something, a button to choose that, and one to let go of it.
private struct Learner: View {
  let name, title: String, has: String?, isLearning: Bool, asking, id: String
  var note: (text: String, isAsking: Bool)?
  let learn: () -> Void, free: () -> Void

  var body: some View {
    HStack(spacing: 4) {
      VStack(alignment: .leading, spacing: 2) {
        Text(name)
        if let note { Text(note.text).font(.caption).foregroundStyle(note.isAsking ? Color.orange : .secondary) }
      }
      Spacer()
      Button(action: learn) {
        Text(isLearning ? asking : has ?? "Learn").font(.callout.monospacedDigit())
          .padding(.horizontal, 12).padding(.vertical, 5)
          .foregroundStyle(isLearning ? Color.black : has == nil ? .white : .lilac)
          .background(isLearning ? Color.orange : .white.opacity(0.1), in: Capsule())
          .frame(minHeight: 44).contentShape(Rectangle())
      }
      .accessibilityLabel(title).accessibilityValue(isLearning ? asking : has ?? "None")
      .accessibilityIdentifier(id)
      if has != nil {
        Button(action: free) { Image(systemName: "xmark").font(.caption).foregroundStyle(.secondary).frame(width: 36, height: 44).contentShape(Rectangle()) }
          .accessibilityLabel("Free \(name)")
      }
    }
    .buttonStyle(.plain)
  }
}
