import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// The picture fills the screen. On a phone the bar at the bottom opens each menu as a sheet;
/// with more room the controls stay open beside it.
struct MainView: View {
  enum Sheet: String, Identifiable { case patches, sound, record; var id: String { rawValue } }

  @Environment(Synth.self) private var synth
  @State private var sheet: Sheet?
  @State private var showsControls = true
  @State private var page = SoundControls.Page.sound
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
        .overlay(alignment: .top) { TroubleView() }
        .overlay(alignment: .bottom) {
          Transport(showPatches: { sheet = .patches }, showRecordings: { sheet = .record }, showSound: { if isWide { withAnimation { showsControls.toggle() } } else { sheet = .sound } })
            .padding(.horizontal, 12).padding(.bottom, 8)
        }
      if isWide && showsControls { SoundControls(page: $page).frame(width: 320).transition(.move(edge: .trailing)) }
    }
    .background(Color.panel)
    #if os(macOS)
    .defaultFocus($isOnPicture, true)
    #endif
    .sheet(item: $sheet) { which in
      switch which {
      case .patches: PatchList(isWide: isWide)
      case .record: RecordView(isWide: isWide)
      case .sound:
        // The bar with Stop is behind this sheet, so it has its own.
        SoundControls(page: $page)
          .safeAreaInset(edge: .top, spacing: 0) {
            HStack { Text("Sound controls").font(.headline); Spacer(); PlayButton(size: 44).accessibilityIdentifier("sheet-play") }
              .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 8).background(Color.panel)
          }
          .presentationDetents([.fraction(0.5), .large]).presentationBackgroundInteraction(.enabled(upThrough: .fraction(0.5)))
          .presentationBackground(Color.panel)
      }
    }
  }
}

/// Play, the patch, the picture and the controls.
private struct Transport: View {
  @Environment(Synth.self) private var synth
  let showPatches: () -> Void, showRecordings: () -> Void, showSound: () -> Void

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
      PictureMenu()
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
private struct Glass: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 26, macOS 26, *) { content.glassEffect(.regular.tint(.black.opacity(0.45)), in: .capsule) }
    else { content.background(.black.opacity(0.35), in: Capsule()).background(.ultraThinMaterial, in: Capsule()).overlay(Capsule().strokeBorder(.white.opacity(0.14))) }
  }
}

/// A photo, a file, or one of ours.
private struct PictureMenu: View {
  @Environment(Synth.self) private var synth
  @State private var choosesPhoto = false
  @State private var choosesFile = false
  @State private var photo: PhotosPickerItem?

  var body: some View {
    Menu {
      Button("Choose a Photo", systemImage: "photo.on.rectangle") { choosesPhoto = true }
      Button("Open a File", systemImage: "folder") { choosesFile = true }
      Section("Pictures to try") { ForEach(Picture.demos) { demo in Button(demo.name) { synth.show(demo) } } }
    } label: { Image(systemName: "photo").font(.title3).frame(width: 48, height: 48).contentShape(Rectangle()) }
    .menuStyle(.button).menuIndicator(.hidden)
    .fixedSize()
    .accessibilityLabel("Picture").accessibilityIdentifier("picture")
    .photosPicker(isPresented: $choosesPhoto, selection: $photo, matching: .images)
    .fileImporter(isPresented: $choosesFile, allowedContentTypes: [.image]) { result in
      guard case .success(let url) = result else { return }
      let allowed = url.startAccessingSecurityScopedResource()
      defer { if allowed { url.stopAccessingSecurityScopedResource() } }
      open(try? Data(contentsOf: url), name: url.deletingPathExtension().lastPathComponent)
    }
    .onChange(of: photo) { _, picked in
      guard let picked else { return }
      photo = nil
      Task { open(try? await picked.loadTransferable(type: Data.self), name: "Your photo") }
    }
  }

  private func open(_ data: Data?, name: String) {
    if let picture = data.flatMap({ Picture(name: name, data: $0) }) { synth.show(picture) }
    else { synth.trouble = "That picture could not be opened." }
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
