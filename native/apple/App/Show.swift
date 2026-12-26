import ChromaKit
import Observation
import SwiftUI

/// The picture on another screen: a projector, a television, or a window of its own. What is
/// shown there is chosen here; the picture, its look and its points are the Synth's.
@MainActor @Observable
final class Show {
  /// One place where it is shown now.
  struct Wall: Identifiable, Equatable { let id: UUID, name: String; var size: CGSize }
  private(set) var walls: [Wall] = []

  /// An iPhone or iPad gives a joined screen the picture alone. Off, the whole app is mirrored there.
  var fillsScreen: Bool { didSet { keep(); onFill() } }
  /// Nothing but black there, while the sound and everything on the device go on.
  var isBlack = false
  var points: Bool { didSet { keep() } }
  /// Off at first: they tell the player something, and an audience little.
  var names: Bool { didSet { keep() } }

  /// The screen may be given to the picture, or taken back.
  @ObservationIgnored var onFill: () -> Void = {}
  /// How often the points were drawn there, for the checks.
  @ObservationIgnored private(set) var drawings = 0
  func draws() -> Bool { drawings += 1; return true }

  var isShowing: Bool { !walls.isEmpty }
  /// Its width over its height. The first place decides, and any other shows the same part of the picture.
  var shape: Double? { walls.first.map { $0.size.width / $0.size.height } }

  func shown(on wall: Wall) {
    guard wall.size.width > 0, wall.size.height > 0 else { return }
    if let i = walls.firstIndex(where: { $0.id == wall.id }) { if walls[i] != wall { walls[i] = wall } } else { walls.append(wall) }
    Awake.stays(true, for: "show")
  }
  func gone(_ id: UUID) {
    walls.removeAll { $0.id == id }
    if walls.isEmpty { isBlack = false; Awake.stays(false, for: "show") } // or the next one would start black
  }

  func style(from device: PointStyle) -> PointStyle {
    var style = device
    style.points = points
    style.names = names
    return style
  }

  private static let place = "show"
  init() {
    let kept = UserDefaults.standard.dictionary(forKey: Self.place) as? [String: Bool] ?? [:]
    fillsScreen = kept["fillsScreen"] ?? true
    points = kept["points"] ?? true
    names = kept["names"] ?? false
  }
  private func keep() { UserDefaults.standard.set(["fillsScreen": fillsScreen, "points": points, "names": names], forKey: Self.place) }
}

/// Keeps the device from falling asleep while anything here needs it: a video that is watched, a
/// recording, a show. Each says so for itself, so that the end of one doesn't end it for another.
@MainActor enum Awake {
  private static var needs: Set<String> = []
  #if os(macOS)
  private static var activity: (any NSObjectProtocol)?
  private static var asked: ProcessInfo.ActivityOptions?
  #endif

  static func stays(_ awake: Bool, for need: String) {
    if awake { needs.insert(need) } else { needs.remove(need) }
    #if os(iOS)
    UIApplication.shared.isIdleTimerDisabled = !needs.isEmpty
    #else
    // A show keeps its screens lit. A recording or a film being made only keeps the Mac going: its screen may turn off.
    let next: ProcessInfo.ActivityOptions? = needs.contains("show") ? .idleDisplaySleepDisabled : needs.contains("recorder") ? .idleSystemSleepDisabled : nil
    guard next != asked else { return }
    if let was = activity { ProcessInfo.processInfo.endActivity(was) }
    activity = next.map { ProcessInfo.processInfo.beginActivity(options: [.userInitiated, $0], reason: "A show or a recording") }
    asked = next
    #endif
  }
}

/// Above the bar with Play while the picture is on another screen: where, and black at one touch.
struct ShowBar: View {
  @Environment(Synth.self) private var synth
  let open: () -> Void

  var body: some View {
    let show = synth.showing
    if let wall = show.walls.first {
      HStack(spacing: 4) {
        Button(action: open) {
          Label("On \(wall.name)", systemImage: "tv").font(.callout).lineLimit(1).padding(.leading, 8).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .accessibilityIdentifier("show-bar")
        Button { show.isBlack.toggle() } label: {
          Text(show.isBlack ? "Show" : "Black").font(.callout.bold()).foregroundStyle(show.isBlack ? Color.panel : .white)
            .padding(.horizontal, 16).frame(minHeight: 32).background(show.isBlack ? Color.white : .white.opacity(0.2), in: Capsule()).frame(minHeight: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(show.isBlack ? "Show the picture on \(wall.name) again" : "Turn \(wall.name) black").accessibilityIdentifier("show-black")
      }
      .buttonStyle(.plain).foregroundStyle(.white).padding(.horizontal, 8).frame(maxWidth: 560).modifier(Glass())
    }
  }
}

/// How to join a screen, and what it shows.
struct ShowControls: View {
  @Environment(Synth.self) private var synth
  @Environment(\.dismiss) private var dismiss
  @Environment(\.openWindow) private var openWindow
  @Environment(\.supportsMultipleWindows) private var hasWindows
  #if os(macOS)
  @Environment(Projector.self) private var projector
  #endif
  let isWide: Bool

  var body: some View {
    @Bindable var show = synth.showing
    NavigationStack {
      Form {
        Group {
          Section {
            ForEach(show.walls) { wall in
              LabeledContent("On \(wall.name)", value: "\(Int(wall.size.width)) × \(Int(wall.size.height))").accessibilityIdentifier("wall")
            }
            #if os(iOS)
            Toggle("Fill it with the picture", isOn: $show.fillsScreen).accessibilityIdentifier("fills-screen")
            #else
            @Bindable var projector = projector
            if projector.screens.isEmpty { Text("No other screen is joined to this Mac.") }
            else {
              Picker("Fill a screen", selection: $projector.chosen) {
                Text("None").tag(String?.none)
                ForEach(projector.screens) { Text($0.name).tag(Optional($0.id)) }
              }
              .tint(.lilac).accessibilityIdentifier("screen")
            }
            #endif
            if hasWindows {
              Button("Open It in a Window", systemImage: "macwindow") {
                openWindow(id: ShowView.window)
                dismiss()
              }
              .accessibilityIdentifier("show-window")
            }
          } footer: { Text(help) }
          Section {
            Toggle("Black", isOn: $show.isBlack).disabled(!show.isShowing)
            Toggle("Points", isOn: $show.points).accessibilityIdentifier("show-points")
            if show.points { Toggle("Note names", isOn: $show.names).accessibilityIdentifier("show-names") }
          } header: { Text("On that screen") } footer: { Text("The colors and filters are the same as here.") }
        }
        .listRowBackground(Color.row)
      }
      .formStyle(.grouped).scrollContentBackground(.hidden).background(Color.panel)
      .navigationTitle("Projector or TV")
      #if os(iOS)
      .navigationBarTitleDisplayMode(.inline)
      #endif
      .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.accessibilityIdentifier("show-done") } }
    }
    #if os(macOS)
    .frame(width: 460, height: 480)
    #else
    .presentationDetents(isWide ? [.large] : [.medium, .large]).presentationBackground(Color.panel)
    #endif
  }

  private var help: String {
    #if os(iOS)
    let join = "Join a projector or TV with a cable, or choose it under Screen Mirroring in Control Center. The picture fills it and the controls stay here. Turned off, it shows all of this screen."
    return hasWindows ? join + " If your iPad gives that screen windows of its own, open the picture in a window and move it there." : join
    #else
    "The picture fills that screen and the controls stay here. A window of its own is for any other place, and for software that can film a window."
    #endif
  }
}
