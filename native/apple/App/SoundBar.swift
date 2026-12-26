import ChromaKit
import SwiftUI

/// The sound that plays, with the ones before and after it, and Save.
///
/// The patches used to open from their name alone, beside Play, and Save stood inside the list. The first
/// person to try the app found neither, and asked for sound presets and a way to save (2.86).
struct SoundBar: View {
  @Environment(Synth.self) private var synth
  @Environment(Library.self) private var library
  let showPatches: () -> Void

  var body: some View {
    HStack(spacing: 0) {
      Button("Previous sound", systemImage: "chevron.left") { step(-1) }.labelStyle(.iconOnly).frame(width: 44, height: 48).contentShape(Rectangle()).accessibilityIdentifier("previous-sound")
      SoundName(show: showPatches).accessibilityIdentifier("patches")
      Button("Next sound", systemImage: "chevron.right") { step(1) }.labelStyle(.iconOnly).frame(width: 44, height: 48).contentShape(Rectangle()).accessibilityIdentifier("next-sound")
      SaveSound().padding(.leading, 4).accessibilityIdentifier("save-sound")
    }
  }
  private func step(_ by: Int) { synth.step(by, among: library.patches + Patch.inOrder) }
}

/// The name of the sound, which opens all of them.
struct SoundName: View {
  @Environment(Synth.self) private var synth
  let show: () -> Void

  var body: some View {
    Button(action: show) {
      HStack(spacing: 8) {
        VStack(alignment: .leading, spacing: 1) {
          Text(synth.patch.name).font(.headline).lineLimit(1)
          Text(synth.isMoved ? "Changed, not saved" : "Choose a sound").font(.caption).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
        }
        Image(systemName: "chevron.up.chevron.down").font(.caption.weight(.semibold)).foregroundStyle(Color.lilac).accessibilityHidden(true)
        Spacer(minLength: 0)
      }
      .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading).padding(.leading, 6).contentShape(Rectangle())
    }
    .buttonStyle(.plain).foregroundStyle(.white)
    .accessibilityLabel("Patch: \(synth.patch.name)").accessibilityHint("Shows all sounds")
  }
}

/// Saves the sound as it is now under a name, from wherever it is heard.
struct SaveSound: View {
  @Environment(Synth.self) private var synth
  @Environment(Library.self) private var library
  @State private var isAsking = false
  @State private var typed = ""
  @State private var saves = 0
  @State private var hasSaved = false

  var body: some View {
    Button { typed = library.patches.first { $0.id == synth.patch.id }?.name ?? ""; isAsking = true } label: {
      Text(hasSaved ? "Saved" : "Save").font(.subheadline.weight(.semibold)).lineLimit(1).fixedSize()
        .padding(.horizontal, 14).frame(minHeight: 36)
        // It stands out once there is something to lose.
        .background(synth.isMoved ? Color.play : .white.opacity(0.16), in: Capsule())
        .frame(minHeight: 48).contentShape(Rectangle())
    }
    .buttonStyle(.plain).foregroundStyle(.white)
    .accessibilityLabel(hasSaved ? "Saved" : "Save this sound")
    .alert("Save this sound", isPresented: $isAsking) {
      TextField(library.nextName, text: $typed)
      Button("Save") { save() }
      Button("Cancel", role: .cancel) {}
    } message: { Text("Every control as it is now. A patch of yours with the same name is replaced.") }
    .task(id: saves) {
      guard saves > 0 else { return }
      hasSaved = true
      try? await Task.sleep(for: .seconds(2))
      hasSaved = false
    }
  }

  private func save() {
    do throws(Library.Problem) {
      synth.saved(as: try library.save(synth.sound, as: typed).saved)
      synth.trouble = nil
      saves += 1
    } catch { synth.trouble = error.words }
  }
}
