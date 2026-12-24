import ChromaKit
import SwiftUI

/// The scanner's four effects, in the order the sound passes them, and then what all of the
/// sound passes on its way out.
struct EffectControls: View {
  @Environment(Synth.self) private var synth

  var body: some View {
    ForEach(EffectSlot.all) { slot in
      let choice = synth.effect(in: slot), effect = slot.effects[choice.wrappedValue]
      Section {
        // Not the picker's own label: with a long line in it, an iPad put the menu below it.
        HStack {
          VStack(alignment: .leading, spacing: 2) {
            Text(slot.name).accessibilityHidden(true) // the menu says it
            if choice.wrappedValue > 0 { Text(effect.about).font(.caption).foregroundStyle(.secondary) }
          }
          Spacer()
          Picker(slot.name, selection: choice) {
            ForEach(slot.effects.indices, id: \.self) { Text(slot.effects[$0].name).tag($0) }
          }
          .labelsHidden().fixedSize().tint(.lilac).accessibilityIdentifier(slot.chooser.key)
        }
        ForEach(Array(effect.sliders.enumerated()), id: \.element) { Dial($1, $0, of: slot) }
      }
    }
    Section("Output") {
      Dial("Reverb", "masterReverbSend", 0...1, .percent)
      Dial("Glue compression", "masterCompression", 0...1, .percent)
      Dial("Saturation", "masterSaturation", 0...1, .percent)
      Dial("Filter cutoff", "masterFilterCutoff", 0...1, .cutoff)
    }
  }
}
