import ChromaKit
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// The camera, a photo or video, a file, or one of ours.
struct PictureMenu: View {
  @Environment(Synth.self) private var synth
  let showLook: () -> Void, showScreens: () -> Void, showAbout: () -> Void
  /// Something asked for elsewhere, by the hints of the first visit.
  @Binding var wish: Wish?
  /// With its name beside it, where there is room.
  var isNamed = false
  enum Wish { case photo, surprise }
  @State private var choosesPhoto = false
  @State private var choosesFile = false
  @State private var photo: PhotosPickerItem?
  /// A video from iCloud can take a while, and a later choice overtakes it.
  @State private var opening: Task<Void, Never>?

  var body: some View {
    Menu {
      Button("Colors and Filters", systemImage: "paintpalette", action: showLook)
      Button("Projector or TV", systemImage: "tv", action: showScreens)
      Button("Use the Camera", systemImage: "camera") { open { Picture(name: "Camera", live: try await Camera.open()) } }
      Button("Choose a Photo or Video", systemImage: "photo.on.rectangle") { choosesPhoto = true }
      Button("Open a File", systemImage: "folder") { choosesFile = true }
      Section {
        Button("Make a New Picture", systemImage: "sparkles") { make { try await synth.surprise(withSound: false) } }
        Button("New Picture and Sound", systemImage: "dice") { make { try await synth.surprise(withSound: true) } }
      }
      // Before the long lists: on a phone the menu is longer than the screen, and what stands last is found by nobody.
      Section { Button("About Chromesthesia", systemImage: "info.circle", action: showAbout) }
      Section("Videos to try") { ForEach(Picture.films) { film in Button(film.name) { open { try await Picture.film(film) } } } }
      Section("Pictures to try") { ForEach(Picture.demos) { demo in Button(demo.name) { open { demo } } } }
    } label: {
      HStack(spacing: 0) {
        Group { if opening == nil { Image(systemName: "photo").font(.title3) } else { ProgressView().controlSize(.small) } }
          .frame(width: 48, height: 48)
        if isNamed {
          Text(synth.picture.name).font(.subheadline.weight(.medium)).lineLimit(1)
          Image(systemName: "chevron.up.chevron.down").font(.caption.weight(.semibold)).foregroundStyle(Color.lilac).padding(.leading, 6).accessibilityHidden(true)
          Spacer(minLength: 0)
        }
      }
      .frame(maxWidth: isNamed ? .infinity : nil).contentShape(Rectangle())
    }
    .menuStyle(.button).menuIndicator(.hidden)
    .fixedSize(horizontal: !isNamed, vertical: true)
    .accessibilityLabel(opening == nil ? "Picture" : "Picture, opening").accessibilityIdentifier("picture")
    // As it is stored: this device plays what it films, and making another copy takes long.
    .photosPicker(isPresented: $choosesPhoto, selection: $photo, matching: .any(of: [.images, .videos]), preferredItemEncoding: .current)
    .fileImporter(isPresented: $choosesFile, allowedContentTypes: [.image, .movie]) { result in
      guard case .success(let url) = result else { return }
      open { try await Self.file(url) }
    }
    .onChange(of: wish) { _, asked in
      switch asked {
      case .photo: choosesPhoto = true
      case .surprise: make { try await synth.surprise(withSound: true) }
      case nil: return
      }
      wish = nil
    }
    .onChange(of: photo) { _, picked in
      guard let picked else { return }
      photo = nil
      open { try await Self.library(picked) }
    }
  }

  private func open(_ next: @escaping @MainActor () async throws -> Picture) {
    make {
      let picture = try await next()
      if Task.isCancelled { picture.live?.end() } else { synth.show(picture); synth.trouble = nil }
    }
  }
  private func make(_ show: @escaping @MainActor () async throws -> Void) {
    opening?.cancel()
    opening = Task {
      do { try await show() } catch {
        if !Task.isCancelled { synth.trouble = (error as? LiveTrouble)?.errorDescription ?? "That could not be opened." }
      }
      if !Task.isCancelled { opening = nil }
    }
  }

  private static func library(_ picked: PhotosPickerItem) async throws -> Picture {
    let kinds = picked.supportedContentTypes
    // A Live Photo is both, and is a photo.
    if kinds.contains(where: { $0.conforms(to: .movie) }) && !kinds.contains(where: { $0.conforms(to: .image) }) {
      guard let video = try await picked.loadTransferable(type: OpenFile.self) else { throw LiveTrouble("That video could not be opened.") }
      return Picture(name: "Your video", live: try await Movie([video.url], keeping: video))
    }
    return try still(await picked.loadTransferable(type: Data.self), "Your photo")
  }

  private static func file(_ url: URL) async throws -> Picture {
    let name = url.deletingPathExtension().lastPathComponent, file = OpenFile(url, isCopy: false)
    if UTType(filenameExtension: url.pathExtension)?.conforms(to: .movie) == true { return Picture(name: name, live: try await Movie([url], keeping: file)) }
    return try withExtendedLifetime(file) { try still(try? Data(contentsOf: url), name) }
  }

  private static func still(_ data: Data?, _ name: String) throws -> Picture {
    guard let picture = data.flatMap({ Picture(name: name, data: $0) }) else { throw LiveTrouble("That picture could not be opened.") }
    return picture
  }
}

/// A person's file, readable for as long as this lives. Photos lends a video for a moment only, so
/// that one is a copy, thrown away afterwards.
private final class OpenFile: Transferable, Sendable {
  let url: URL
  private let isCopy: Bool, isLent: Bool

  init(_ url: URL, isCopy: Bool) {
    self.url = url
    self.isCopy = isCopy
    isLent = !isCopy && url.startAccessingSecurityScopedResource()
  }
  deinit {
    if isCopy { try? FileManager.default.removeItem(at: url) }
    if isLent { url.stopAccessingSecurityScopedResource() }
  }

  static var transferRepresentation: some TransferRepresentation {
    FileRepresentation(importedContentType: .movie) { lent in
      let copy = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).\(lent.file.pathExtension)")
      try FileManager.default.copyItem(at: lent.file, to: copy)
      return OpenFile(copy, isCopy: true)
    }
  }
}
