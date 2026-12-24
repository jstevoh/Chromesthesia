import CoreGraphics
import ImageIO
import SwiftUI

/// Something to play: one image, or a wide and a tall drawing of the same scene.
struct Picture: Identifiable, Equatable {
  let id: String
  let name: String
  private enum Source { case image(CGImage), demo(String) }
  private let source: Source

  static func == (a: Picture, b: Picture) -> Bool { a.id == b.id }

  /// The one that fits a view of this shape, width over height.
  @MainActor func image(for shape: Double) -> CGImage {
    switch source {
    case .image(let image): image
    case .demo(let file): Self.demo("\(file)-\(shape < 1 ? "tall" : "wide")")
    }
  }

  init(name: String, image: CGImage) {
    id = UUID().uuidString
    self.name = name
    source = .image(image)
  }

  /// A person's own photo or file. Turned the way it was taken, and no larger than a screen needs.
  init?(name: String, data: Data) {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil), let image = Self.read(source) else { return nil }
    self.init(name: name, image: image)
  }

  private static func read(_ source: CGImageSource) -> CGImage? {
    CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2560,
    ] as CFDictionary)
  }

  private init(demo file: String, _ name: String) {
    id = file
    self.name = name
    source = .demo(file)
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
}
