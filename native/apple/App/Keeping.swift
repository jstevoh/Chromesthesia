import ChromaKit
import CoreTransferable
import ImageIO
import SwiftUI
import UniformTypeIdentifiers

/// iCloud's key-value store. Without iCloud, or in a build signed without it, it holds nothing
/// and the patches are kept on this device alone.
struct ICloud: Cloud {
  static let changed = NSUbiquitousKeyValueStore.didChangeExternallyNotification
  private let store = NSUbiquitousKeyValueStore.default
  init() { store.synchronize() }
  var keys: [String] { Array(store.dictionaryRepresentation.keys) }
  func read(_ key: String) -> Data? { store.data(forKey: key) }
  func write(_ data: Data, _ key: String) { store.set(data, forKey: key) }
  func remove(_ key: String) { store.removeObject(forKey: key) }
}

extension Library {
  /// This device's.
  static func own() -> Library {
    Library(folder: place("Patches"), cloud: ICloud())
  }
}

extension LastSound {
  /// This device's, if the app was used before.
  static func own() -> LastSound? { (try? Data(contentsOf: place("Last Sound.json"))).flatMap(LastSound.init(data:)) }
  /// If it can't be written, the app opens on the one before.
  func keep() {
    try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
    try? data().write(to: URL.applicationSupportDirectory.appending(path: "Last Sound.json"), options: .atomic)
  }
}

extension PathShelf {
  /// This device's.
  static func own() -> PathShelf { (try? Data(contentsOf: place("Scan Paths.json"))).map(PathShelf.init(data:)) ?? PathShelf() }
  func keep() throws {
    try FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
    try data().write(to: URL.applicationSupportDirectory.appending(path: "Scan Paths.json"), options: .atomic)
  }
}

/// Where the app keeps something. The UI tests' first visit finds nothing there.
private func place(_ name: String) -> URL {
  let url = URL.applicationSupportDirectory.appending(path: name)
  #if DEBUG
  if CommandLine.arguments.contains("--first-visit") { try? FileManager.default.removeItem(at: url) }
  #endif
  return url
}

/// A patch on its way out as a file. It is written, and its picture read, when it is sent, not
/// each time the button is drawn.
struct SentPatch: Transferable, @unchecked Sendable { // neither is changed once it is made
  let patch: Patch
  var picture: Picture?

  var fileName: String { PatchFile(patch).fileName }

  static var transferRepresentation: some TransferRepresentation {
    FileRepresentation(exportedContentType: .json) { sent in
      let folder = URL.temporaryDirectory.appending(path: UUID().uuidString), image = await sent.picture?.image(for: 1.6), file = PatchFile(sent.patch, picture: image.flatMap(jpeg))
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let url = folder.appending(path: file.fileName)
      try file.data().write(to: url)
      return SentTransferredFile(url)
    }
  }

  /// Small enough to send: the web app's size.
  static func jpeg(_ image: CGImage) -> Data? {
    let scale = min(1, 1280 / Double(max(image.width, image.height))), width = max(1, Int(Double(image.width) * scale)), height = max(1, Int(Double(image.height) * scale))
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
      let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { return nil }
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    let data = NSMutableData()
    guard let small = context.makeImage(), let to = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
    CGImageDestinationAddImage(to, small, [kCGImageDestinationLossyCompressionQuality: 0.88] as CFDictionary)
    return CGImageDestinationFinalize(to) ? data as Data : nil
  }
}

extension Synth {
  /// Plays a patch that came from outside. A sound that was changed and not saved is kept in the
  /// library first, because this takes its place. Returns what to tell the person.
  func open(_ file: PatchFile, keepingIn library: Library) -> String {
    var words = "Opened “\(file.name)”."
    if isMoved {
      do { words += " Your sound before it is saved as “\(try library.saveBeside(sound, as: "Before \(file.name)").name)”." }
      catch { return error.words }
    }
    load(file.patch)
    if let data = file.picture, let picture = Picture(name: file.name, data: data) { show(picture) }
    if file.leftOut > 0 { words += " \(file.leftOut) of its settings made no sense here and were left out." }
    return words
  }

  /// The same for a patch file, or for a link to one. The words say what went wrong if it can't be read.
  func open(_ url: URL, keepingIn library: Library) -> String {
    do throws(PatchFile.Problem) {
      guard url.isFileURL else { return open(try PatchFile(link: url.absoluteString), keepingIn: library) }
      let allowed = url.startAccessingSecurityScopedResource()
      defer { if allowed { url.stopAccessingSecurityScopedResource() } }
      if let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > PatchFile.mostBytes { throw .tooBig }
      guard let data = try? Data(contentsOf: url) else { return "That file could not be read." }
      return open(try PatchFile(data: data), keepingIn: library)
    } catch { return error.words }
  }
}
