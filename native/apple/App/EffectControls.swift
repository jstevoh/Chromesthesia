import ChromaKit
import SwiftUI

/// The scanner's four effects, in the order the sound passes them, and then what all of the
/// sound passes on its way out.
struct EffectControls: View {
  var body: some View {
    EffectSlots(EffectSlot.all)
    Section("Output") {
      Dial("Reverb", "masterReverbSend", 0...1, .percent)
      Dial("Glue compression", "masterCompression", 0...1, .percent)
      Dial("Saturation", "masterSaturation", 0...1, .percent)
      Dial("Filter cutoff", "masterFilterCutoff", 0...1, .cutoff)
    }
  }
}

/// A menu for each slot, and under it the sliders of the effect that is in it.
struct EffectSlots: View {
  @Environment(Synth.self) private var synth
  let slots: [EffectSlot]
  init(_ slots: [EffectSlot]) { self.slots = slots }

  var body: some View {
    ForEach(slots) { slot in
      let choice = synth.effect(in: slot), effect = slot.effects[choice.wrappedValue]
      Section {
        Described(slot.name, choice.wrappedValue > 0 ? effect.about : nil) {
          Picker(slot.name, selection: choice) {
            ForEach(slot.effects.indices, id: \.self) { Text(slot.effects[$0].name).tag($0) }
          }
          .accessibilityIdentifier(slot.chooser.key)
        }
        ForEach(Array(effect.sliders.enumerated()), id: \.element) { Dial($1, $0, of: slot) }
      }
    }
  }
}

/// A menu with a line under its name on what is chosen. The line is not in the picker's own
/// label: with a long one there, an iPad put the menu below it.
struct Described<Menu: View>: View {
  let name: String, about: String?, menu: Menu
  init(_ name: String, _ about: String?, @ViewBuilder menu: () -> Menu) { self.name = name; self.about = about; self.menu = menu() }

  var body: some View {
    HStack {
      VStack(alignment: .leading, spacing: 2) {
        Text(name).accessibilityHidden(true) // the menu says it
        if let about { Text(about).font(.caption).foregroundStyle(.secondary) }
      }
      Spacer()
      menu.labelsHidden().fixedSize().tint(.lilac)
    }
  }
}
