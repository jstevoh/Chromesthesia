import ChromaKit
import SwiftUI

@main
struct ChromesthesiaApp: App {
  #if os(iOS)
  @UIApplicationDelegateAdaptor(ProjectorFinder.self) private var finder
  #else
  @State private var projector: Projector
  #endif
  @State private var synth: Synth
  @State private var recorder: Recorder
  @Environment(\.scenePhase) private var phase
  @State private var library: Library
  @State private var showsAbout = false
  @State private var midi: Midi

  init() {
    #if DEBUG && os(iOS)
    TouchLog.start()
    #endif
    let synth = Synth(), library = Library.own()
    _synth = State(initialValue: synth)
    _library = State(initialValue: library)
    _recorder = State(initialValue: Recorder(synth))
    _midi = State(initialValue: Midi(synth, library))
    #if os(iOS)
    ProjectorFinder.synth = synth
    #else
    _projector = State(initialValue: Projector(synth))
    #endif
  }

  var body: some Scene {
    #if os(macOS)
    Window("Chromesthesia", id: "main") {
      root.frame(minWidth: 760, minHeight: 520)
        #if DEBUG
        .task { await OpeningCheck.run(synth) }
        .task { await ShowCheck.run(synth, projector) }
        #endif
    }
      .defaultSize(width: 1180, height: 760)
      .commands {
        CommandGroup(replacing: .appInfo) { Button("About Chromesthesia") { showsAbout = true } }
        CommandMenu("Sound") {
          Button(synth.isPlaying ? "Stop" : "Play") { synth.toggle() }.keyboardShortcut(.space, modifiers: [])
          Button("Next Sound") { synth.step(1, among: library.patches + Patch.inOrder) }.keyboardShortcut(.rightArrow)
          Button("Previous Sound") { synth.step(-1, among: library.patches + Patch.inOrder) }.keyboardShortcut(.leftArrow)
        }
        CommandMenu("Show") { ShowCommands(show: synth.showing, projector: projector) }
      }
    // For a screen that the app doesn't fill by itself, and for software that films a window.
    Window("Chromesthesia Picture", id: ShowView.window) { ShowView(name: "Window").environment(synth).preferredColorScheme(.dark) }
      .defaultSize(width: 960, height: 540).windowStyle(.hiddenTitleBar).defaultLaunchBehavior(.suppressed).restorationBehavior(.disabled)
    #else
    WindowGroup { root.onChange(of: phase) { if phase == .background { recorder.outOfSight() } else { recorder.inSight() } } }
    // On an iPad whose second screen has windows of its own, where the app may not fill it by itself.
    WindowGroup("Chromesthesia Picture", id: ShowView.window) { ShowView(name: "Window").environment(synth).preferredColorScheme(.dark).statusBarHidden() }
      .handlesExternalEvents(matching: [])
    #endif
  }

  #if os(macOS)
  private static let ends = NSApplication.willTerminateNotification
  #else
  private static let ends = UIApplication.willTerminateNotification
  #endif

  private var root: some View {
    MainView(showsAbout: $showsAbout)
      #if os(macOS)
      .environment(projector)
      #elseif DEBUG
      .overlay(alignment: .bottom) { if CommandLine.arguments.contains("--rehearse-projector") { ShowView(name: "Rehearsal").frame(width: 256, height: 144).padding(.bottom, 170).allowsHitTesting(false).accessibilityIdentifier("rehearsal") } }
      .overlay { if PlugInCheck.isAsked { PlugInCheck() } }
      #endif
      .environment(synth).environment(library).environment(midi).environment(recorder).preferredColorScheme(.dark).tint(.accentColor)
      // Left at any moment, it opens again on what was playing. Once a second, because a phone may
      // close an app that is not in front without a word.
      .task { while !Task.isCancelled { try? await Task.sleep(for: .seconds(1)); synth.keep() } }
      .onChange(of: phase) { synth.keep() }
      // A patch file opened from another app.
      .onOpenURL { synth.trouble = synth.open($0, keepingIn: library) }
      .onReceive(NotificationCenter.default.publisher(for: ICloud.changed).receive(on: DispatchQueue.main)) { _ in library.sync() }
      .onReceive(NotificationCenter.default.publisher(for: Self.ends)) { _ in
        synth.keep()
        midi.close()
      }
  }
}
