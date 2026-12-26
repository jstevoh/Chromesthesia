import ChromaKit
import ChromaUnit
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// The plug-in's window: the app's picture and the app's controls, with the choices that only a plug-in has under the
/// picture. A host gives it anything from a quarter of a phone to a large window.
struct PlugInView: View {
  private let unit: ChromaUnit
  @State private var synth: Synth
  @State private var playing: Playing
  @State private var page = SoundControls.Page.sound
  /// The picture the song has.
  @State private var shown: Picture

  init(unit: ChromaUnit) {
    let picture = Picture(unit.picture)
    self.unit = unit
    _synth = State(initialValue: Synth(unit.engine, playing: unit.last, picture, shape: SongPicture.shape))
    _playing = State(initialValue: unit.playing)
    _shown = State(initialValue: picture)
  }

  var body: some View {
    GeometryReader { space in
      let isWide = space.size.width > 620, layout = isWide ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
      layout {
        VStack(spacing: 8) {
          // Always the same part of the picture, or a song would sound otherwise in another window.
          StageView().aspectRatio(SongPicture.shape, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 12))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .overlay(alignment: .top) { if let trouble = synth.trouble { Text(trouble).font(.callout).padding(10).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10)).padding(8) } }
          PlugInBar(playing: $playing)
        }
        .padding(10)
        .frame(maxHeight: isWide ? .infinity : space.size.height * 0.45)
        SoundControls(page: $page, pages: SoundControls.Page.allCases.filter { $0 != .midi }).frame(maxWidth: isWide ? 320 : .infinity)
      }
    }
    .background(Color.panel)
    .environment(synth)
    .environment(\.colorScheme, .dark).tint(.play)
    .onChange(of: playing) { _, next in unit.playing = next }
    .onAppear(perform: connect)
    .onDisappear { unit.onLoad(nil) }
    // The host's automation moves the sliders too.
    .task { while !Task.isCancelled { try? await Task.sleep(for: .milliseconds(100)); if unit.hostMoved() { synth.moved() } } }
  }

  private func connect() {
    synth.onChange = { [weak synth, unit] in if let synth { unit.edited(synth.patch, sound: synth.sound) } }
    synth.onPicture = { [weak synth] in if let synth { keep(synth.picture) } }
    unit.onLoad { [weak synth, unit] in
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          let picture = Picture(unit.picture)
          shown = picture
          synth?.follow(unit.last, picture)
          playing = unit.playing
        }
      }
    }
  }

  /// A person's picture goes into the song as a JPEG, and the points read that one from now on: what is heard now is
  /// what the song opens with.
  private func keep(_ picture: Picture) {
    guard picture != shown else { return }
    shown = picture
    if Picture.demos.contains(picture) { unit.show(.demo(picture.id)) }
    else if let image = picture.image(for: SongPicture.shape), let jpeg = SentPatch.jpeg(image) { unit.show(.photo(name: picture.name, jpeg: jpeg)) }
  }
}

extension Picture {
  fileprivate init(_ song: SongPicture) {
    switch song {
    case .demo(let file): self = Self.demos.first { $0.id == file } ?? Self.demos[0]
    case .photo(let name, let jpeg): self = Picture(name: name, data: jpeg) ?? Self.demos[0]
    }
  }
}

/// The patch, the picture, and how keys and the song play it.
private struct PlugInBar: View {
  @Environment(Synth.self) private var synth
  @Binding var playing: Playing

  var body: some View {
    HStack(spacing: 4) {
      Button("Previous patch", systemImage: "chevron.left") { synth.step(-1) }.modifier(BarButton())
      Menu {
        ForEach(Patch.grouped(Patch.shipped), id: \.group) { group in
          Menu(group.group) { ForEach(group.patches) { patch in Button(patch.name) { synth.load(patch) } } }
        }
      } label: {
        VStack(alignment: .leading, spacing: 1) {
          Text(synth.patch.name).font(.headline).lineLimit(1)
          Text(synth.picture.name).font(.caption).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
      }
      .menuIndicator(.hidden).accessibilityLabel("Patch: \(synth.patch.name)")
      Button("Next patch", systemImage: "chevron.right") { synth.step(1) }.modifier(BarButton())
      StillMenu()
      Menu {
        Picker("Sounds", selection: $playing.plays) {
          Text("While a key is held").tag(Engine.Plays.withKeys)
          Text("While the song plays").tag(Engine.Plays.withSong)
          Text("Always").tag(Engine.Plays.always)
        }
        .pickerStyle(.inline)
        Toggle("Keys choose the key", isOn: $playing.keysPick)
        Toggle("Follow the song’s tempo", isOn: $playing.followsTempo)
      } label: { Image(systemName: "pianokeys").font(.title3).frame(width: 44, height: 44).contentShape(Rectangle()) }
        .menuIndicator(.hidden).fixedSize().accessibilityLabel("Keys and tempo")
    }
    .menuStyle(.button).buttonStyle(.plain).foregroundStyle(.white)
    .padding(.horizontal, 6)
    .background(Color.row, in: RoundedRectangle(cornerRadius: 12))
  }
}

private struct BarButton: ViewModifier {
  func body(content: Content) -> some View { content.labelStyle(.iconOnly).frame(width: 44, height: 44).contentShape(Rectangle()) }
}

/// One of our pictures, a photo or a file.
private struct StillMenu: View {
  @Environment(Synth.self) private var synth
  @State private var choosesPhoto = false
  @State private var choosesFile = false
  @State private var photo: PhotosPickerItem?

  var body: some View {
    Menu {
      Button("Choose a Photo", systemImage: "photo.on.rectangle") { choosesPhoto = true }
      Button("Open a File", systemImage: "folder") { choosesFile = true }
      Section("Pictures to try") { ForEach(Picture.demos) { demo in Button(demo.name) { synth.show(demo) } } }
    } label: { Image(systemName: "photo").font(.title3).frame(width: 44, height: 44).contentShape(Rectangle()) }
      .menuIndicator(.hidden).fixedSize().accessibilityLabel("Picture")
      .photosPicker(isPresented: $choosesPhoto, selection: $photo, matching: .images)
      .fileImporter(isPresented: $choosesFile, allowedContentTypes: [.image]) { result in
        guard case .success(let url) = result else { return }
        let isLent = url.startAccessingSecurityScopedResource()
        defer { if isLent { url.stopAccessingSecurityScopedResource() } }
        show(try? Data(contentsOf: url), url.deletingPathExtension().lastPathComponent)
      }
      .onChange(of: photo) { _, picked in
        guard let picked else { return }
        photo = nil
        Task { show(try? await picked.loadTransferable(type: Data.self), "Your photo") }
      }
  }

  private func show(_ data: Data?, _ name: String) {
    if let picture = data.flatMap({ Picture(name: name, data: $0) }) { synth.show(picture); synth.trouble = nil }
    else { synth.trouble = "That picture could not be opened." }
  }
}
