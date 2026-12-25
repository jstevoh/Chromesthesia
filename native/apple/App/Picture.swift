import ChromaKit
import CoreGraphics
import ImageIO
import SwiftUI

/// Something to play: one image, a wide and a tall drawing of the same scene, or a picture that moves.
struct Picture: Identifiable, Equatable {
  let id: String
  let name: String
  private enum Source { case image(CGImage), demo(String), live(any LivePicture) }
  private let source: Source
  /// The points' colours that go with one of ours. Told by the name, so nobody else's picture may have them.
  private(set) var palette: [RGB]?

  static func == (a: Picture, b: Picture) -> Bool { a.id == b.id }

  /// The video or the camera, when it is one.
  var live: (any LivePicture)? { if case .live(let live) = source { live } else { nil } }

  /// The one that fits a view of this shape, width over height. A picture that moves has none.
  @MainActor func image(for shape: Double) -> CGImage? {
    switch source {
    case .live: nil
    case .image(let image): image
    case .demo(let file): Self.demo("\(file)-\(shape < 1 ? "tall" : "wide")")
    }
  }

  init(name: String, image: CGImage) {
    id = UUID().uuidString
    self.name = name
    source = .image(image)
  }

  init(name: String, live: any LivePicture) {
    id = UUID().uuidString
    self.name = name
    source = .live(live)
  }

  /// A person's own photo or file. Turned the way it was taken, and no larger than a 4K video needs.
  init?(name: String, data: Data) {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil), let image = Self.read(source) else { return nil }
    self.init(name: name, image: image)
  }

  private static func read(_ source: CGImageSource) -> CGImage? {
    CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 3840,
    ] as CFDictionary)
  }

  private init(demo file: String, _ name: String) {
    id = file
    self.name = name
    source = .demo(file)
    palette = Look.offered.pictures[name]
  }

  /// Read when it is first shown: reading all ten first cost the app about 0.1 s of opening on a Mac.
  @MainActor private static func demo(_ file: String) -> CGImage {
    if let kept, kept.file == file { return kept.image }
    guard let url = Bundle.main.url(forResource: file, withExtension: "jpg"), let source = CGImageSourceCreateWithURL(url as CFURL, nil), let image = read(source)
    else { preconditionFailure("the app is missing \(file).jpg") }
    kept = (file, image)
    return image
  }
  @MainActor private static var kept: (file: String, image: CGImage)?

  /// Drawn by the web app's own code (scripts/native/resources.mjs).
  static let demos = [
    Picture(demo: "lake", "Lake at Dusk"), Picture(demo: "rose-window", "Rose Window"), Picture(demo: "night-city", "Night City"),
    Picture(demo: "meadow", "Meadow"), Picture(demo: "aurora", "Aurora"),
  ]

  /// The web app's demo videos, drawn by its own code too.
  struct Film: Identifiable { let id, name: String }
  static let films = [Film(id: "lanterns", name: "Lanterns"), Film(id: "koi", name: "Koi Pond"), Film(id: "lava", name: "Lava Lamp")]
  @MainActor static func film(_ film: Film) async throws -> Picture {
    let files = ["wide", "tall"].compactMap { Bundle.main.url(forResource: "\(film.id)-\($0)", withExtension: "mp4") }
    var picture = Picture(name: film.name, live: try await Movie(files))
    picture.palette = Look.offered.pictures[film.name]
    return picture
  }
}
