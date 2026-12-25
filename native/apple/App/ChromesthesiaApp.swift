import ChromaKit
import SwiftUI

@main
struct ChromesthesiaApp: App {
  @State private var synth: Synth
  @State private var recorder: Recorder
  @Environment(\.scenePhase) private var phase
  @State private var library = Library.own()
  @State private var showsAbout = false

  init() {
    let synth = Synth()
    _synth = State(initialValue: synth)
    _recorder = State(initialValue: Recorder(synth))
  }

  var body: some Scene {
    #if os(macOS)
    Window("Chromesthesia", id: "main") {
      root.frame(minWidth: 760, minHeight: 520)
        #if DEBUG
        .task { await OpeningCheck.run(synth) }
        #endif
    }
      .defaultSize(width: 1180, height: 760)
      .commands {
        CommandGroup(replacing: .appInfo) { Button("About Chromesthesia") { showsAbout = true } }
        CommandMenu("Sound") {
          Button(synth.isPlaying ? "Stop" : "Play") { synth.toggle() }.keyboardShortcut(.space, modifiers: [])
          Button("Next Patch") { synth.step(1) }.keyboardShortcut(.rightArrow)
          Button("Previous Patch") { synth.step(-1) }.keyboardShortcut(.leftArrow)
        }
      }
    #else
    WindowGroup { root.onChange(of: phase) { if phase == .background { recorder.outOfSight() } } }
    #endif
  }

  private var root: some View {
    MainView(showsAbout: $showsAbout).environment(synth).environment(library).environment(recorder).preferredColorScheme(.dark).tint(.accentColor)
      // Left at any moment, it opens again on what was playing. Once a second, because a phone may
      // close an app that is not in front without a word.
      .task { while !Task.isCancelled { try? await Task.sleep(for: .seconds(1)); synth.keep() } }
      .onChange(of: phase) { synth.keep() }
      #if os(macOS)
      .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) { _ in synth.keep() }
      #endif
      // A patch file opened from another app.
      .onOpenURL { synth.trouble = synth.open($0, keepingIn: library) }
      .onReceive(NotificationCenter.default.publisher(for: ICloud.changed).receive(on: DispatchQueue.main)) { _ in library.sync() }
  }
}
