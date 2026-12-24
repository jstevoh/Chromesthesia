import CoreGraphics
import Foundation

/// A picture as the engine reads it: small, RGBA, rows from the top.
public struct Pixels: Sendable {
  /// The size the web app scans at, whatever the picture's.
  public static let width = 320, height = 180

  public let width, height: Int
  public let rgba: [UInt8]

  /// The part of `image` that shows when it fills a view of this shape (width over height),
  /// so that a point plays the colour seen under it.
  public init?(_ image: CGImage, filling shape: Double) {
    guard shape > 0, shape.isFinite else { return nil }
    let w = Self.width, h = Self.height, iw = Double(image.width), ih = Double(image.height)
    var data = [UInt8](repeating: 0, count: w * h * 4)
    let drawn = data.withUnsafeMutableBytes { bytes -> Bool in
      guard let space = CGColorSpace(name: CGColorSpace.sRGB),
        let context = CGContext(data: bytes.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
      else { return false }
      context.interpolationQuality = .medium
      // What shows, in the picture's own pixels, stretched over the whole of the scan.
      let shownW = min(iw, ih * shape), shownH = min(ih, iw / shape), sx = Double(w) / shownW, sy = Double(h) / shownH
      context.draw(image, in: CGRect(x: (shownW - iw) / 2 * sx, y: (shownH - ih) / 2 * sy, width: iw * sx, height: ih * sy))
      return true
    }
    guard drawn else { return nil }
    width = w
    height = h
    rgba = data
  }
}
