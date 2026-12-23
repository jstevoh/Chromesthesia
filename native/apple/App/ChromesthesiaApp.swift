import SwiftUI

@main
struct ChromesthesiaApp: App {
  @State private var synth = Synth()

  var body: some Scene {
    #if os(macOS)
    Window("Chromesthesia", id: "main") { root.frame(minWidth: 760, minHeight: 520) }
      .defaultSize(width: 1180, height: 760)
      .commands {
        CommandMenu("Sound") {
          Button(synth.isPlaying ? "Stop" : "Play") { synth.toggle() }.keyboardShortcut(.space, modifiers: [])
          Button("Next Patch") { synth.step(1) }.keyboardShortcut(.rightArrow)
          Button("Previous Patch") { synth.step(-1) }.keyboardShortcut(.leftArrow)
        }
      }
    #else
    WindowGroup { root }
    #endif
  }

  private var root: some View {
    MainView().environment(synth).preferredColorScheme(.dark).tint(.accentColor)
  }
}
