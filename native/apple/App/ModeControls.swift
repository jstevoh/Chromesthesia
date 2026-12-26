import ChromaKit
import SwiftUI

/// What makes the sound from the picture, and the controls of its own that each mode has. A new
/// mode is a name and a line here, and a section in a file of its own.
struct ModeControls: View {
  /// By their names in a saved patch.
  static let modes: [String: (name: String, about: String)] = [
    "points": ("Points", "Each point plays the color under it."),
    "landscape": ("Landscape", "Bright is high ground, dark is low. The loop each point draws over it is the wave you hear."),
    "score": ("Score", "A line reads the picture from side to side. Higher is a higher note, and brighter is louder."),
    "colour": ("Color", "Each main color of the picture is an instrument, in its own octave. Black is silent."),
  ]
  @Environment(Synth.self) private var synth

  var body: some View {
    let mode = synth.mode
    Section {
      Picker("Sound mode", selection: synth.choice("soundMode")) {
        ForEach(Array(Parameter.named("soundMode").choices.enumerated()), id: \.offset) { Text(Self.modes[$1]?.name ?? $1).tag($0) }
      }
      .tint(.lilac).accessibilityIdentifier("soundMode")
    } footer: { Text(Self.modes[mode]?.about ?? "").accessibilityIdentifier("mode-about") }
    if mode == "landscape" { LandscapeControls() }
    if mode == "score" { ScoreControls() }
    if mode == "colour" { ColorControls() }
  }
}
