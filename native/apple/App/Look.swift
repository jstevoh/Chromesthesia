import SwiftUI

/// The colours of the panels and sheets. They are solid, because on glass over a bright picture
/// small words came to 1.7 to 3.3 to 1; on these, secondary ones have 5.8.
extension Color {
  static let panel = Color(red: 0.075, green: 0.067, blue: 0.106)
  static let row = Color(red: 0.133, green: 0.122, blue: 0.176)
  /// The accent, light enough for words.
  static let lilac = Color(red: 0.655, green: 0.545, blue: 0.980)
  static let play = Color(red: 0.486, green: 0.302, blue: 0.922)
}

/// Play or Stop, in the bar and on top of a sheet that covers the bar.
struct PlayButton: View {
  @Environment(Synth.self) private var synth
  var size: CGFloat = 52

  var body: some View {
    Button { synth.toggle() } label: {
      Image(systemName: synth.isPlaying ? "stop.fill" : "play.fill").font(size > 48 ? .title2 : .body).foregroundStyle(.white).frame(width: size, height: size)
        .background(synth.isPlaying ? Color.white.opacity(0.2) : .play, in: Circle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(synth.isPlaying ? "Stop" : "Play")
    .accessibilityValue(synth.isWaiting ? "Waiting for the speakers" : "")
  }
}
