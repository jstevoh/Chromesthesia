import ChromaKit
import SwiftUI

/// Score mode: the picture is read from side to side, and its rows are the pitches.
struct ScoreControls: View {
  @Environment(Synth.self) private var synth

  var body: some View {
    let onTheBeat = synth.toggle("scoreSynced"), bpm = synth.binding("bpm").wrappedValue
    Section {
      Dial("Sweep", "scoreTime", 0.5...60, .said { Score.sweep($0, bpm: bpm, onTheBeat: onTheBeat.wrappedValue) }, byEar: true)
      Toggle("On the beat", isOn: onTheBeat)
      if onTheBeat.wrappedValue { Dial("Tempo", "bpm", 40...240, .beats) }
      Picker("Direction", selection: synth.choice("scoreDirection")) { Text("Left to right").tag(0); Text("Right to left").tag(1); Text("There and back").tag(2) }.tint(.lilac)
      Dial("Detail", "scoreDetail", 0...1, .percent)
      Dial("Light needed for a note", "triggerThreshold", 0...1, .percent)
      Dial("Fade", "scoreFade", 0.01...4, .seconds, byEar: true)
      Dial("Stereo width", "scoreWidth", 0...1, .percent)
    } header: { Text("Score") } footer: { Text("The line reads the picture. Higher in the picture is a higher note, and brighter is louder. Detail leaves out what is evenly bright.") }
    Section("Pitch") {
      Dial("Lowest", "scoreLow", 30...1000, .pitch, byEar: true)
      Dial("Range", "scoreOctaves", 1...8, .said { String(format: "%.1f octaves", $0) })
      LabeledContent("Rows") {
        Picker("Rows", selection: synth.choice("scoreRows")) { Text("64").tag(0); Text("128").tag(1); Text("256").tag(2) }
          .pickerStyle(.segmented).labelsHidden().frame(maxWidth: 170)
      }
      Toggle("Keep to a scale", isOn: synth.toggle("isScaleLocked"))
      Choice("Scale", "scaleName")
      Picker("Root", selection: synth.choice("rootNoteIndex")) { ForEach(Note.names.indices, id: \.self) { Text(Note.names[$0]).tag($0) } }.tint(.lilac)
    }
  }
}
