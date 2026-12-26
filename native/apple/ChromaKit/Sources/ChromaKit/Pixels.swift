import Accelerate
import CoreGraphics
import CoreVideo
import Foundation
import ImageIO

/// A picture as the engine reads it: small, RGBA, rows from the top.
public struct Pixels: Sendable {
  /// The size the web app scans at, whatever the picture's.
  public static let width = 320, height = 180

  public let width, height: Int
  public let rgba: [UInt8]

  /// Made by hand, for the tests.
  init(width: Int, height: Int, rgba: [UInt8]) {
    self.width = width
    self.height = height
    self.rgba = rgba
  }

  /// The colour at a place, 0 to 1 across and down.
  public func colour(x: Double, y: Double) -> RGB {
    let column = Int(max(0, min(Double(width - 1), x * Double(width)))), row = Int(max(0, min(Double(height - 1), y * Double(height)))), at = (row * width + column) * 4
    return RGB(Double(rgba[at]) / 255, Double(rgba[at + 1]) / 255, Double(rgba[at + 2]) / 255)
  }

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

  /// The same of one frame of a video or a camera. On the processor: asked for by a busy screen,
  /// the graphics chip took up to 1.1 s for one of these, and the points played what was gone.
  /// Its numbers are taken as they are, as a browser does.
  public init?(_ frame: Frame, filling shape: Double) {
    guard let data = Self.read(frame, filling: shape, w: Self.width, h: Self.height, order: [2, 1, 0, 3]) else { return nil }
    width = Self.width
    height = Self.height
    rgba = data
  }

  /// The part of a frame that fills a view of this shape, upright and `w` by `h`. `order` says which of its blue,
  /// green, red and nothing comes first, second, third and last.
  static func read(_ frame: Frame, filling shape: Double, w: Int, h: Int, order: [UInt8]) -> [UInt8]? {
    let buffer = frame.buffer, aside = frame.turn.isOnItsSide
    guard shape > 0, shape.isFinite, CVPixelBufferGetPixelFormatType(buffer) == kCVPixelFormatType_32BGRA, CVPixelBufferLockBaseAddress(buffer, .readOnly) == kCVReturnSuccess else { return nil }
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let start = CVPixelBufferGetBaseAddress(buffer) else { return nil }

    // The part that shows, as it is stored: across is down in a frame on its side.
    let row = CVPixelBufferGetBytesPerRow(buffer), storedW = CVPixelBufferGetWidth(buffer), storedH = CVPixelBufferGetHeight(buffer)
    let (shownW, shownH) = Self.shown(Double(aside ? storedH : storedW), Double(aside ? storedW : storedH), shape)
    let cutW = min(storedW, max(1, Int((aside ? shownH : shownW).rounded()))), cutH = min(storedH, max(1, Int((aside ? shownW : shownH).rounded())))
    var part = vImage_Buffer(data: start + (storedH - cutH) / 2 * row + (storedW - cutW) / 2 * 4, height: vImagePixelCount(cutH), width: vImagePixelCount(cutW), rowBytes: row)

    var small = [UInt8](repeating: 0, count: w * h * 4), data = small
    let alone = vImage_Flags(kvImageDoNotTile), (turns, isMirrored) = frame.turn.steps
    let isDone = small.withUnsafeMutableBytes { small -> Bool in data.withUnsafeMutableBytes { data -> Bool in
      let (sw, sh) = aside ? (h, w) : (w, h)
      var scaled = vImage_Buffer(data: small.baseAddress, height: vImagePixelCount(sh), width: vImagePixelCount(sw), rowBytes: sw * 4)
      var upright = vImage_Buffer(data: data.baseAddress, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 4)
      guard vImageScale_ARGB8888(&part, &scaled, nil, alone) == kvImageNoError,
        vImageRotate90_ARGB8888(&scaled, &upright, turns, [0, 0, 0, 255], alone) == kvImageNoError
      else { return false }
      // The first memory again, now for an upright one: mirrored or as it is, then blue and red change places.
      var turned = vImage_Buffer(data: small.baseAddress, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 4)
      let isTurned = isMirrored ? vImageHorizontalReflect_ARGB8888(&upright, &turned, alone) : vImageCopyBuffer(&upright, &turned, 4, alone)
      return isTurned == kvImageNoError && vImagePermuteChannels_ARGB8888(&turned, &upright, order, alone) == kvImageNoError
    } }
    return isDone ? data : nil
  }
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
  /// Quarter turns against the clock that set it upright, and whether left and right are then swapped.
  var steps: (turns: UInt8, isMirrored: Bool) {
    switch self {
    case .up: (0, false)
    case .right: (3, false)
    case .down: (2, false)
    case .left: (1, false)
    case .upMirrored: (0, true)
    case .leftMirrored: (3, true)
    case .downMirrored: (2, true)
    case .rightMirrored: (1, true)
    }
  }
  /// The same as a turn round the middle of a layer. A Mac's layers count up from the bottom, an iPhone's down from the top.
  public func upright(fromTheTop: Bool) -> CGAffineTransform {
    let (turns, isMirrored) = steps, turn = CGAffineTransform(rotationAngle: (fromTheTop ? -1 : 1) * Double(turns) * .pi / 2)
    return isMirrored ? turn.concatenating(CGAffineTransform(scaleX: -1, y: 1)) : turn
  }
  public var isOnItsSide: Bool { [.left, .right, .leftMirrored, .rightMirrored].contains(self) }
}
