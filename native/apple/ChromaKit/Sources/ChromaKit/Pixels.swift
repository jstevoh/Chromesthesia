import CoreGraphics
import CoreImage
import CoreVideo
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
      let (shownW, shownH) = Self.shown(iw, ih, shape), sx = Double(w) / shownW, sy = Double(h) / shownH
      context.draw(image, in: CGRect(x: (shownW - iw) / 2 * sx, y: (shownH - ih) / 2 * sy, width: iw * sx, height: ih * sy))
      return true
    }
    guard drawn else { return nil }
    width = w
    height = h
    rgba = data
  }

  /// The size of the middle of a picture that fills a view of this shape.
  private static func shown(_ w: Double, _ h: Double, _ shape: Double) -> (Double, Double) { (min(w, h * shape), min(h, w / shape)) }

  /// The same of one frame of a video or a camera. The graphics chip does it, so thirty a second
  /// cost little; an iPhone allows that only while the app is on the screen.
  public init?(_ frame: Frame, filling shape: Double) {
    guard shape > 0, shape.isFinite, let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
    let w = Self.width, h = Self.height, image = CIImage(cvPixelBuffer: frame.buffer).oriented(frame.turn), all = image.extent
    let (shownW, shownH) = Self.shown(all.width, all.height, shape)
    let fit = CGAffineTransform(translationX: -all.midX + shownW / 2, y: -all.midY + shownH / 2)
      .concatenating(CGAffineTransform(scaleX: Double(w) / shownW, y: Double(h) / shownH))
    var data = [UInt8](repeating: 0, count: w * h * 4)
    data.withUnsafeMutableBytes { bytes in
      guard let start = bytes.baseAddress else { return }
      Self.reader.render(image.clampedToExtent().transformed(by: fit, highQualityDownsample: true), toBitmap: start, rowBytes: w * 4, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBA8, colorSpace: space)
    }
    guard data[3] == 255 else { return nil } // the chip was refused, and drew nothing
    width = w
    height = h
    rgba = data
  }
  /// Colours are averaged as sRGB numbers, as Core Graphics and browsers do.
  private static let reader = CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.sRGB) as Any, .cacheIntermediates: false])
}

/// One frame of a video or a camera, and how it must be turned to stand upright.
public struct Frame: @unchecked Sendable { // nobody writes to a buffer once it is handed out
  public let buffer: CVPixelBuffer
  public let turn: CGImagePropertyOrientation
  public init(_ buffer: CVPixelBuffer, turn: CGImagePropertyOrientation = .up) { self.buffer = buffer; self.turn = turn }
}

extension CGImagePropertyOrientation {
  /// A video file's own turn: an upright iPhone video is stored lying on its side.
  init(_ track: CGAffineTransform) {
    self = switch (track.a.rounded(), track.b.rounded(), track.c.rounded(), track.d.rounded()) {
    case (0, 1, -1, 0): .right
    case (-1, 0, 0, -1): .down
    case (0, -1, 1, 0): .left
    case (-1, 0, 0, 1): .upMirrored
    case (1, 0, 0, -1): .downMirrored
    case (0, 1, 1, 0): .leftMirrored
    case (0, -1, -1, 0): .rightMirrored
    default: .up
    }
  }
  var isOnItsSide: Bool { [.left, .right, .leftMirrored, .rightMirrored].contains(self) }
}
