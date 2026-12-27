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
  /// And how wide: with room, the sound and the picture share one bar.
  @State private var broad = 400.0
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
        .onGeometryChange(for: CGSize.self) { $0.size } action: { high = $0.height; broad = $0.width }
        .overlay { if visit.stage == .start, !synth.isPlaying, synth.picture == Picture.demos[0] { TapToPlay() } }
        .overlay(alignment: .top) {
          VStack(spacing: 0) {
            TroubleView()
            if showsLegend { LegendView(isLow: high < 560).modifier(KeepsClear(name: "legend")).padding(12).frame(maxWidth: .infinity, alignment: .leading) }
          }
        }
        .overlay(alignment: .bottom) {
          OneGlass {
            VStack(spacing: 8) {
              if visit.stage == .hints { FirstHints(choosePhoto: { wish = .photo }, showPatches: { sheet = .patches }, surprise: { wish = .surprise }, close: { withAnimation { visit.end() } }) }
              ShowBar { sheet = .screens }
              LiveBar()
              Transport(isBroad: broad >= 680, wish: $wish, showPatches: { sheet = .patches }, showRecordings: { sheet = .record }, showSound: showSound, showLook: showLook, showScreens: { sheet = .screens }, showAbout: { showsAbout = true })
            }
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
        .frame(width: SoundControls.broad).transition(.move(edge: .trailing))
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
      case .sound: overPicture { SoundName { sheet = .patches }.accessibilityIdentifier("sheet-patches"); SaveSound().accessibilityIdentifier("sheet-save") } _: { SoundControls(page: $page) }
      case .look: overPicture { Text("Colors and filters").font(.headline); Spacer() } _: { LookControls() }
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
  private func overPicture(@ViewBuilder head: () -> some View, @ViewBuilder _ controls: () -> some View) -> some View {
    controls()
      .safeAreaInset(edge: .top, spacing: 0) { HeadRow { head(); PlayButton(size: 44).accessibilityIdentifier("sheet-play") } }
      .presentationDetents([.fraction(0.5), .large]).presentationBackgroundInteraction(.enabled(upThrough: .fraction(0.5)))
      .presentationBackground(Color.panel)
  }
}

/// The title over a page of controls, and a button.
private struct Head<Beside: View>: View {
  let title: String, beside: Beside
  init(_ title: String, @ViewBuilder beside: () -> Beside) { self.title = title; self.beside = beside() }

  var body: some View {
    HeadRow { Text(title).font(.headline); Spacer(); beside }
  }
}
private struct HeadRow<Content: View>: View {
  @ViewBuilder let content: Content
  var body: some View {
    HStack { content }.padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 8).background(Color.panel)
  }
}

/// The sound over the picture and the controls, or all in one row where there is room.
private struct Transport: View {
  let isBroad: Bool
  @Binding var wish: PictureMenu.Wish?
  let showPatches: () -> Void, showRecordings: () -> Void, showSound: () -> Void, showLook: () -> Void, showScreens: () -> Void, showAbout: () -> Void

  var body: some View {
    // One layout for both: turning the phone must not make the picture's menu anew while it opens a video.
    let layout = isBroad ? AnyLayout(HStackLayout(spacing: 6)) : AnyLayout(VStackLayout(spacing: 8))
    layout {
      SoundBar(showPatches: showPatches).padding(isBroad ? 0 : 4).padding(.trailing, isBroad ? 0 : 4).modifier(Glass(isOn: !isBroad))
      HStack(spacing: 6) {
        PlayButton().accessibilityIdentifier("play")
        PictureMenu(showLook: showLook, showScreens: showScreens, showAbout: showAbout, wish: $wish, isNamed: !isBroad)
        RecordButton(show: showRecordings)
        Button(action: showSound) { Image(systemName: "slider.horizontal.3").font(.title3).frame(width: 48, height: 48).contentShape(Rectangle()) }
          .accessibilityLabel("Sound controls").accessibilityIdentifier("sound")
      }
      .padding(isBroad ? 0 : 8).modifier(Glass(isOn: !isBroad))
    }
    .buttonStyle(.plain)
    .foregroundStyle(.white)
    .padding(.horizontal, isBroad ? 12 : 0).padding(.vertical, isBroad ? 8 : 0)
    .modifier(Glass(isOn: isBroad))
    .frame(maxWidth: isBroad ? 660 : 560)
  }
}

/// Bars of glass that lie together, drawn as one. Each alone looks at the picture under it for itself, which over a video is
/// work for every frame. With no spacing they keep their own shapes.
struct OneGlass<Content: View>: View {
  @ViewBuilder let content: Content
  var body: some View {
    if #available(iOS 26, macOS 26, *) { GlassEffectContainer(spacing: 0) { content } } else { content }
  }
}

/// The system's glass where there is one, its older blur elsewhere.
struct Glass: ViewModifier {
  /// Off, it keeps the view it is on as it is. An `if` around it would make that view anew.
  var isOn = true
  func body(content: Content) -> some View {
    if #available(iOS 26, macOS 26, *) { content.glassEffect(isOn ? .regular.tint(.black.opacity(0.45)) : .identity, in: .capsule) }
    else {
      content.background(.black.opacity(isOn ? 0.35 : 0), in: Capsule()).background(.ultraThinMaterial.opacity(isOn ? 1 : 0), in: Capsule())
        .overlay(Capsule().strokeBorder(.white.opacity(isOn ? 0.14 : 0)).allowsHitTesting(false))
    }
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
