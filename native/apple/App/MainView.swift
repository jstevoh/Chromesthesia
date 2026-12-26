import SwiftUI

/// The picture fills the screen. On a phone the bar at the bottom opens each menu as a sheet;
/// with more room the controls stay open beside it.
struct MainView: View {
  enum Sheet: String, Identifiable { case patches, sound, look, record, screens; var id: String { rawValue } }

  @Environment(Synth.self) private var synth
  #if DEBUG
  @Environment(Recorder.self) private var recorder
  #endif
  @Binding var showsAbout: Bool
  @State private var sheet: Sheet?
  @State private var showsControls = true
  @State private var page = SoundControls.Page.sound
  /// With room beside the picture: the look stands there in place of the sound controls.
  @State private var showsLook = false
  @State private var visit = FirstVisit()
  @State private var wish: PictureMenu.Wish?
  /// How high the picture is.
  @State private var high = 800.0
  #if os(iOS)
  @Environment(\.horizontalSizeClass) private var width
  private var isWide: Bool { width == .regular }
  #else
  private let isWide = true
  /// Whether the keyboard is on the picture.
  @FocusState private var isOnPicture: Bool
  #endif

  var body: some View {
    // Side by side, not SwiftUI's inspector: on an iPad that lies over the picture and hides points.
    HStack(spacing: 0) {
      StageView()
        #if os(macOS)
        // Something must take the keyboard as the window opens, or the first text field does: the
        // path's formula, where a key pressed changes the path. A click here leaves the formula.
        .focusable(interactions: .edit).focusEffectDisabled().focused($isOnPicture)
        #endif
        .onGeometryChange(for: Double.self) { $0.size.height } action: { high = $0 }
        .overlay { if visit.stage == .start, !synth.isPlaying, synth.picture == Picture.demos[0] { TapToPlay() } }
        .overlay(alignment: .top) {
          VStack(spacing: 0) {
            TroubleView()
            if showsLegend { LegendView(isLow: high < 560).modifier(KeepsClear(name: "legend")).padding(12).frame(maxWidth: .infinity, alignment: .leading) }
          }
        }
        .overlay(alignment: .bottom) {
          VStack(spacing: 8) {
            if visit.stage == .hints { FirstHints(choosePhoto: { wish = .photo }, surprise: { wish = .surprise }, close: { withAnimation { visit.end() } }) }
            ShowBar { sheet = .screens }
            LiveBar()
            Transport(wish: $wish, showPatches: { sheet = .patches }, showRecordings: { sheet = .record }, showSound: showSound, showLook: showLook, showScreens: { sheet = .screens }, showAbout: { showsAbout = true })
          }
          .modifier(KeepsClear(name: "bars"))
          .padding(.horizontal, 12).padding(.bottom, 8)
        }
      if isWide && showsControls {
        Group {
          if showsLook {
            LookControls().safeAreaInset(edge: .top, spacing: 0) {
              Head("Colors and filters") { Button("Close", systemImage: "xmark") { showsLook = false }.labelStyle(.iconOnly).buttonStyle(.plain).frame(width: 44, height: 44).accessibilityIdentifier("close-look") }
            }
          } else { SoundControls(page: $page) }
        }
        .frame(width: 320).transition(.move(edge: .trailing))
      }
    }
    .background(Color.panel)
    .modifier(OffersProjector())
    .onChange(of: synth.isPlaying) { if synth.isPlaying { withAnimation { visit.played() } } }
    #if os(macOS)
    .defaultFocus($isOnPicture, true)
    #endif
    #if DEBUG
    .task { await StoreScene.show(synth, recorder) { wanted, on in page = on; sheet = isWide && wanted == .sound ? nil : wanted } }
    #endif
    .sheet(isPresented: $showsAbout) { AboutView() }
    .sheet(item: $sheet) { which in
      switch which {
      case .patches: PatchList(isWide: isWide)
      case .record: RecordView(isWide: isWide)
      case .screens: ShowControls(isWide: isWide)
      case .sound: overPicture("Sound controls") { SoundControls(page: $page) }
      case .look: overPicture("Colors and filters") { LookControls() }
      }
    }
  }

  /// While the points are heard and seen. On a phone it waits until the hints are closed, so that they don't fight over the picture.
  private var showsLegend: Bool {
    synth.isPlaying && synth.shows.points && synth.playsPoints && !(visit.stage == .hints && high < 1000)
  }

  private func showSound() {
    guard isWide else { return sheet = .sound }
    withAnimation { if showsLook && showsControls { showsLook = false } else { showsLook = false; showsControls.toggle() } }
  }
  private func showLook() {
    guard isWide else { return sheet = .look }
    withAnimation { showsLook = true; showsControls = true }
  }

  /// Half a phone's screen, with the picture still there to touch. The bar with Stop is behind it, so it has its own.
  private func overPicture(_ title: String, @ViewBuilder _ controls: () -> some View) -> some View {
    controls()
      .safeAreaInset(edge: .top, spacing: 0) { Head(title) { PlayButton(size: 44).accessibilityIdentifier("sheet-play") } }
      .presentationDetents([.fraction(0.5), .large]).presentationBackgroundInteraction(.enabled(upThrough: .fraction(0.5)))
      .presentationBackground(Color.panel)
  }
}

/// The title over a page of controls, and a button.
private struct Head<Beside: View>: View {
  let title: String, beside: Beside
  init(_ title: String, @ViewBuilder beside: () -> Beside) { self.title = title; self.beside = beside() }

  var body: some View {
    HStack { Text(title).font(.headline); Spacer(); beside }
      .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 8).background(Color.panel)
  }
}

/// Play, the patch, the picture and the controls.
private struct Transport: View {
  @Environment(Synth.self) private var synth
  @Binding var wish: PictureMenu.Wish?
  let showPatches: () -> Void, showRecordings: () -> Void, showSound: () -> Void, showLook: () -> Void, showScreens: () -> Void, showAbout: () -> Void

  var body: some View {
    HStack(spacing: 6) {
      PlayButton().accessibilityIdentifier("play")
      Button(action: showPatches) {
        VStack(alignment: .leading, spacing: 1) {
          Text(synth.patch.name).font(.headline).lineLimit(1)
          Text(synth.picture.name).font(.caption).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading).padding(.leading, 6).contentShape(Rectangle())
      }
      .accessibilityLabel("Patch: \(synth.patch.name)").accessibilityIdentifier("patches")
      PictureMenu(showLook: showLook, showScreens: showScreens, showAbout: showAbout, wish: $wish)
      RecordButton(show: showRecordings)
      Button(action: showSound) { Image(systemName: "slider.horizontal.3").font(.title3).frame(width: 48, height: 48).contentShape(Rectangle()) }
        .accessibilityLabel("Sound controls").accessibilityIdentifier("sound")
    }
    .buttonStyle(.plain)
    .foregroundStyle(.white)
    .padding(8)
    .frame(maxWidth: 560)
    .modifier(Glass())
  }
}

/// The system's glass where there is one, its older blur elsewhere.
struct Glass: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 26, macOS 26, *) { content.glassEffect(.regular.tint(.black.opacity(0.45)), in: .capsule) }
    else { content.background(.black.opacity(0.35), in: Capsule()).background(.ultraThinMaterial, in: Capsule()).overlay(Capsule().strokeBorder(.white.opacity(0.14))) }
  }
}

private struct TroubleView: View {
  @Environment(Synth.self) private var synth

  var body: some View {
    if let trouble = synth.trouble {
      HStack {
        Text(trouble).font(.callout)
        Button("Close", systemImage: "xmark") { synth.trouble = nil }.labelStyle(.iconOnly).buttonStyle(.plain).frame(width: 44, height: 44)
      }
      .padding(.leading, 16).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12)).padding()
    }
  }
}
