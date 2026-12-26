import ChromaKit
import SwiftUI

/// Color as an instrument: the picture's main colors, what each one plays, and its dials.
struct ColorControls: View {
  @Environment(Synth.self) private var synth

  var body: some View {
    Section {
      // A video's colors change by themselves.
      TimelineView(.periodic(from: .now, by: 0.5)) { _ in
        VStack(spacing: 6) {
          ForEach(Array(synth.colors.enumerated().reversed()), id: \.offset) { place, color in Swatch(color: color, place: place, isOn: synth.toggle("colourOn", place)) }
        }
      }
    } header: { Text("Colors, high to low") } footer: { Text("Each color plays its own instrument in its own octave. Where a point stands in the picture picks the note.") }
    Section("Color") {
      LabeledContent("Colors") {
        Picker("Colors", selection: synth.choice("colourCount")) { ForEach(2...6, id: \.self) { Text("\($0)").tag($0) } }
          .pickerStyle(.segmented).labelsHidden().frame(maxWidth: 220)
      }
      Dial("Octaves between colors", "colourSpread", 0...2, .plain)
      Dial("Picture in the tone", "colourTone", 0...1, .percent)
    }
  }
}

/// One color of the picture. Tap it to silence it, and again to hear it.
private struct Swatch: View {
  let color: PictureColor, place: Int
  @Binding var isOn: Bool

  var body: some View {
    Button { isOn.toggle() } label: {
      HStack(spacing: 12) {
        RoundedRectangle(cornerRadius: 8).fill(Color(red: color.red, green: color.green, blue: color.blue))
          .overlay(RoundedRectangle(cornerRadius: 8).stroke(.white.opacity(0.25)))
          .frame(width: 44, height: 32)
        VStack(alignment: .leading, spacing: 1) {
          Text(color.instrument)
          Text(share).font(.caption).foregroundStyle(.secondary)
        }
        Spacer()
        Image(systemName: isOn ? "speaker.wave.2.fill" : "speaker.slash.fill").foregroundStyle(isOn ? Color.lilac : .secondary)
      }
      .opacity(isOn ? 1 : 0.5)
      .frame(minHeight: 44).contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(color.instrument), \(share)").accessibilityValue(isOn ? "On" : "Off").accessibilityAddTraits(.isButton)
    .accessibilityIdentifier("colourOn.\(place)")
  }
  private var share: String { color.share < 0.01 ? "Under 1 % of the picture" : "\(Int((color.share * 100).rounded())) % of the picture" }
}
