import CoreGraphics
import ImageIO
import SwiftUI

/// Something to play: one image, or a wide and a tall drawing of the same scene.
struct Picture: Identifiable, Equatable {
  let id: String
  let name: String
  private let wide, tall: CGImage

  static func == (a: Picture, b: Picture) -> Bool { a.id == b.id }

  /// The one that fits a view of this shape, width over height.
  func image(for shape: Double) -> CGImage { shape < 1 ? tall : wide }

  init(name: String, image: CGImage) {
    id = UUID().uuidString
    self.name = name
    wide = image
    tall = image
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
    func one(_ shape: String) -> CGImage {
      guard let url = Bundle.main.url(forResource: "\(file)-\(shape)", withExtension: "jpg"), let source = CGImageSourceCreateWithURL(url as CFURL, nil), let image = Self.read(source)
      else { preconditionFailure("the app is missing \(file)-\(shape).jpg") }
      return image
    }
    wide = one("wide")
    tall = one("tall")
  }

  /// Drawn by the web app's own code (scripts/native/resources.mjs).
  static let demos = [
    Picture(demo: "lake", "Lake at Dusk"), Picture(demo: "rose-window", "Rose Window"), Picture(demo: "night-city", "Night City"),
    Picture(demo: "meadow", "Meadow"), Picture(demo: "aurora", "Aurora"),
  ]
}
