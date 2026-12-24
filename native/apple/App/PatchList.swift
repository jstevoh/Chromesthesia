import ChromaKit
import SwiftUI

struct PatchList: View {
  @Environment(Synth.self) private var synth
  @Environment(\.dismiss) private var dismiss
  @State private var search = ""
  /// On an iPad the sheet is a card, and half of one shows four patches.
  let isWide: Bool

  private var found: [Patch] {
    search.isEmpty ? Synth.patches : Synth.patches.filter { $0.name.localizedStandardContains(search) || $0.about.localizedStandardContains(search) }
  }

  var body: some View {
    NavigationStack {
      ScrollViewReader { scroll in
        List(found) { patch in
          Button { synth.load(patch) } label: {
            HStack {
              VStack(alignment: .leading, spacing: 2) {
                Text(patch.name).font(.body.weight(.medium))
                Text(patch.about).font(.caption).foregroundStyle(.secondary)
              }
              Spacer()
              if patch.id == synth.patch.id { Image(systemName: "checkmark").foregroundStyle(.tint).accessibilityHidden(true) }
            }
            .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .accessibilityAddTraits(patch.id == synth.patch.id ? .isSelected : [])
          .listRowBackground(Color.row)
        }
        .scrollContentBackground(.hidden).background(Color.panel)
        .onAppear { scroll.scrollTo(synth.patch.id, anchor: .center) }
        .overlay { if found.isEmpty { ContentUnavailableView.search(text: search) } }
      }
      .searchable(text: $search, prompt: "Search patches")
      .navigationTitle("Patches")
      .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
    }
    .tint(.lilac)
    #if os(macOS)
    .frame(width: 460, height: 520)
    #else
    .presentationDetents(isWide ? [.large] : [.medium, .large])
    .presentationBackground(Color.panel)
    #endif
  }
}
