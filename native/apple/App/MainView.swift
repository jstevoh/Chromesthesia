import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// The picture fills the screen. On a phone the bar at the bottom opens each menu as a sheet;
/// with more room the controls stay open beside it.
struct MainView: View {
  enum Sheet: String, Identifiable { case patches, sound; var id: String { rawValue } }

  @Environment(Synth.self) private var synth
  @State private var sheet: Sheet?
  @State private var showsControls = true
  #if os(iOS)
  @Environment(\.horizontalSizeClass) private var width
  private var isWide: Bool { width == .regular }
  #else
  private let isWide = true
  #endif

  var body: some View {
    StageView()
      .overlay(alignment: .top) { TroubleView() }
      .overlay(alignment: .bottom) {
        Transport(showPatches: { sheet = .patches }, showSound: { if isWide { showsControls.toggle() } else { sheet = .sound } })
          .padding(.horizontal, 12).padding(.bottom, 8)
      }
      .inspector(isPresented: Binding { isWide && showsControls } set: { if isWide { showsControls = $0 } }) {
        SoundControls().inspectorColumnWidth(min: 280, ideal: 320, max: 400)
      }
      .sheet(item: $sheet) { which in
        switch which {
        case .patches: PatchList()
        case .sound: SoundControls().presentationDetents([.fraction(0.45), .large]).presentationBackgroundInteraction(.enabled(upThrough: .fraction(0.45)))
        }
      }
  }
}

/// Play, the patch, the picture and the controls.
private struct Transport: View {
  @Environment(Synth.self) private var synth
  let showPatches: () -> Void, showSound: () -> Void

  var body: some View {
    HStack(spacing: 6) {
      Button { synth.toggle() } label: {
        Image(systemName: synth.isPlaying ? "stop.fill" : "play.fill").font(.title2).frame(width: 52, height: 52)
          .background(synth.isPlaying ? AnyShapeStyle(.white.opacity(0.16)) : AnyShapeStyle(Color(red: 0.486, green: 0.302, blue: 0.922)), in: Circle())
      }
      .accessibilityLabel(synth.isPlaying ? "Stop" : "Play").accessibilityIdentifier("play")
      Button(action: showPatches) {
        VStack(alignment: .leading, spacing: 1) {
          Text(synth.patch.name).font(.headline).lineLimit(1)
          Text(synth.picture.name).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading).padding(.leading, 6).contentShape(Rectangle())
      }
      .accessibilityLabel("Patch: \(synth.patch.name)").accessibilityIdentifier("patches")
      PictureMenu()
      Button(action: showSound) { Image(systemName: "slider.horizontal.3").font(.title3).frame(width: 48, height: 48).contentShape(Rectangle()) }
        .accessibilityLabel("Sound controls").accessibilityIdentifier("sound")
    }
    .buttonStyle(.plain)
    .padding(8)
    .frame(maxWidth: 560)
    .modifier(Glass())
  }
}

/// The system's glass where there is one, its older blur elsewhere.
private struct Glass: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 26, macOS 26, *) { content.glassEffect(.regular, in: .capsule) }
    else { content.background(.ultraThinMaterial, in: Capsule()).overlay(Capsule().strokeBorder(.white.opacity(0.14))) }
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
