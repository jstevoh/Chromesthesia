import ChromaKit
import SwiftUI

/// The first visit, as on the web: the picture under one "Tap to play", then what to try next.
/// It is over once something has been played on this device and the hints are closed.
@MainActor @Observable
final class FirstVisit {
  enum Stage { case start, hints, over }
  private(set) var stage: Stage

  private static let place = "hasPlayed"
  init() { stage = UserDefaults.standard.bool(forKey: Self.place) ? .over : .start }

  /// However it was started.
  func played() {
    guard stage == .start else { return }
    UserDefaults.standard.set(true, forKey: Self.place)
    stage = .hints
  }
  func end() { stage = .over }
}

/// One button over the whole picture, so that a touch anywhere on it starts the sound.
struct TapToPlay: View {
  @Environment(Synth.self) private var synth

  var body: some View {
    Button { synth.play() } label: {
      VStack(spacing: 18) {
        Label("Tap to play", systemImage: "play.fill").font(.title2.bold()).foregroundStyle(Color.panel)
          .padding(.horizontal, 30).frame(minHeight: 64).background(.white, in: Capsule())
          .padding(10).background(.white.opacity(0.3), in: Capsule())
        Text("Points of light read this picture. The color under each one is its note.")
          .font(.subheadline).multilineTextAlignment(.center).foregroundStyle(.white)
          .padding(.horizontal, 16).padding(.vertical, 8).background(.black.opacity(0.6), in: RoundedRectangle(cornerRadius: 16)).frame(maxWidth: 320)
      }
      .padding(.horizontal, 24)
      .frame(maxWidth: .infinity, maxHeight: .infinity).contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel("Tap to play").accessibilityHint("Points of light read this picture. The color under each one is its note.").accessibilityIdentifier("tap-to-play")
  }
}

/// What to try next. Three of the four do it for you.
struct FirstHints: View {
  let choosePhoto: () -> Void, showPatches: () -> Void, surprise: () -> Void, close: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack {
        Text("You are hearing the picture. Next:").font(.subheadline.bold())
        Spacer()
        Button("Close the hints", systemImage: "xmark", action: close).labelStyle(.iconOnly).frame(width: 44, height: 44).contentShape(Rectangle()).accessibilityIdentifier("hints-close")
      }
      .padding(.leading, 4).frame(height: 32)
      row("Drag the picture to scan there", "hand.draw")
      Button { close(); showPatches() } label: { row("Try another sound", "waveform", isButton: true) }.accessibilityIdentifier("hint-sound")
      Button { close(); choosePhoto() } label: { row("Play your own photo or video", "photo.badge.plus", isButton: true) }.accessibilityIdentifier("hint-photo")
      Button { close(); surprise() } label: { row("Get a new picture and sound", "sparkles", isButton: true) }.accessibilityIdentifier("hint-surprise")
    }
    .buttonStyle(.plain).foregroundStyle(.white)
    .padding(12)
    .background(Color.panel.opacity(0.92), in: RoundedRectangle(cornerRadius: 20))
    .overlay { RoundedRectangle(cornerRadius: 20).strokeBorder(.white.opacity(0.14)).allowsHitTesting(false) }
    .frame(maxWidth: 560)
    .accessibilityElement(children: .contain).accessibilityLabel("Things to try")
  }
  private func row(_ words: String, _ icon: String, isButton: Bool = false) -> some View {
    HStack(spacing: 12) {
      Image(systemName: icon).frame(width: 32, height: 32).background(.white.opacity(0.15), in: Circle()).accessibilityHidden(true)
      Text(words).font(.subheadline)
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 10).frame(minHeight: 44).background(.white.opacity(isButton ? 0.1 : 0), in: RoundedRectangle(cornerRadius: 12)).contentShape(Rectangle())
  }
}
