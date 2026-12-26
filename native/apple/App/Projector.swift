import ChromaKit
import SwiftUI

#if os(iOS)
/// A projector or television joined to an iPhone or iPad, by cable or AirPlay. The system makes a
/// scene for it, which these fill with the picture; without a window there it mirrors the app.
///
/// The system asks in two ways. An app built with Xcode 26 is offered the scene (`ProjectorFinder`);
/// one built with Xcode 27 has to ask for it on iOS 27 (`OffersProjector`).
final class ProjectorFinder: NSObject, UIApplicationDelegate {
  static var synth: Synth?

  func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
    let scene = UISceneConfiguration(name: nil, sessionRole: session.role)
    if session.role == .windowExternalDisplayNonInteractive { scene.delegateClass = ProjectorScene.self }
    return scene
  }
}

final class ProjectorScene: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private var scene: UIWindowScene?
  private var id = UUID() // each window's own: the last one's view may leave late

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    self.scene = scene as? UIWindowScene
    ProjectorFinder.synth?.showing.onFill = { [weak self] in self?.follow() }
    follow()
  }
  func sceneDidDisconnect(_ scene: UIScene) {
    self.scene = nil
    follow()
  }

  private func follow() {
    guard let synth = ProjectorFinder.synth else { return }
    guard let scene, synth.showing.fillsScreen else {
      window?.isHidden = true
      window = nil
      return synth.showing.gone(id)
    }
    guard window == nil else { return }
    id = UUID()
    let window = UIWindow(windowScene: scene)
    window.rootViewController = UIHostingController(rootView: ShowView(name: "the big screen", given: id).environment(synth).preferredColorScheme(.dark))
    window.isHidden = false // not the key window: a keyboard goes on playing the app
    self.window = window
  }
}

/// Asks for the scene, from the main screen.
struct OffersProjector: ViewModifier {
  func body(content: Content) -> some View {
    #if compiler(>=6.4)
    if #available(iOS 27, *) { content.background(Asking().accessibilityHidden(true)) } else { content }
    #else
    content
    #endif
  }

  #if compiler(>=6.4)
  @available(iOS 27, *)
  private struct Asking: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Asker { Asker() }
    func updateUIViewController(_ asker: Asker, context: Context) {}
  }
  @available(iOS 27, *)
  private final class Asker: UIViewController {
    private var kept: UISceneAccessoryRegistration?
    override func viewDidLoad() {
      super.viewDidLoad()
      view.isUserInteractionEnabled = false
      let scene = UISceneConfiguration(name: nil, sessionRole: .windowExternalDisplayNonInteractive)
      scene.delegateClass = ProjectorScene.self
      kept = registerSceneAccessory(.externalNonInteractive(sceneConfiguration: scene))
    }
  }
  #endif
}

#else

/// Nothing to ask for on a Mac: it has its screens.
struct OffersProjector: ViewModifier { func body(content: Content) -> some View { content } }

/// Fills one of a Mac's other screens. Only when asked: a second screen on a desk is no projector.
@MainActor @Observable
final class Projector {
  struct Screen: Identifiable, Equatable { let id, name: String }
  /// Those without the app's own window.
  private(set) var screens: [Screen] = []
  /// Kept while it is unplugged: at a show the cable goes back in, and the picture with it.
  var chosen: String? { didSet { if chosen != oldValue { follow() } } }

  @ObservationIgnored private let synth: Synth
  @ObservationIgnored private(set) var window: NSWindow?
  @ObservationIgnored private var id = UUID() // each window's own: the last one's view may leave late
  @ObservationIgnored private var watching: [any NSObjectProtocol] = []

  init(_ synth: Synth) {
    self.synth = synth
    for name in [NSApplication.didChangeScreenParametersNotification, NSApplication.didFinishLaunchingNotification, NSWindow.didChangeScreenNotification] {
      watching.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.follow() } })
    }
  }

  private func follow() {
    let own = NSApp.windows.first { $0 !== window && $0.isVisible && $0.canBecomeMain && $0.title == "Chromesthesia" }?.screen
    let others = NSScreen.screens.filter { $0 != own }
    let found = others.map { Screen(id: $0.lasting, name: $0.localizedName) }
    if found != screens { screens = found }

    guard let screen = others.first(where: { $0.lasting == chosen }) else { return close() }
    if let window {
      if window.frame != screen.frame { window.setFrame(screen.frame, display: true) }
      return
    }
    id = UUID()
    let wall = Wall(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
    wall.isReleasedWhenClosed = false
    wall.backgroundColor = .black
    wall.level = NSWindow.Level(rawValue: NSWindow.Level.mainMenu.rawValue + 1) // over that screen's menu bar
    wall.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
    wall.contentView = NSHostingView(rootView: ShowView(name: screen.localizedName, given: id).environment(synth).preferredColorScheme(.dark))
    wall.setFrame(screen.frame, display: true)
    window = wall
    wall.orderFrontRegardless()
  }
  private func close() {
    guard let window else { return }
    self.window = nil
    window.contentView = nil
    window.close()
    synth.showing.gone(id)
  }

  /// Never takes the keyboard from the controls.
  private final class Wall: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
  }
}

private extension NSScreen {
  /// The same after the cable was out: its number may not be.
  var lasting: String {
    let number = (deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0
    guard let id = CGDisplayCreateUUIDFromDisplayID(number)?.takeRetainedValue() else { return "\(number)" }
    return CFUUIDCreateString(nil, id) as String
  }
}

/// The Mac's menu for it.
struct ShowCommands: View {
  @Environment(\.openWindow) private var openWindow
  @Bindable var show: Show
  @Bindable var projector: Projector

  var body: some View {
    Picker("Fill a Screen", selection: $projector.chosen) {
      Text("None").tag(String?.none)
      ForEach(projector.screens) { Text($0.name).tag(Optional($0.id)) }
    }
    Button("Picture in a Window") { openWindow(id: ShowView.window) }
    Divider()
    Toggle("Black", isOn: $show.isBlack).keyboardShortcut("b").disabled(!show.isShowing)
    Toggle("Points", isOn: $show.points)
    Toggle("Note Names", isOn: $show.names)
  }
}
#endif
