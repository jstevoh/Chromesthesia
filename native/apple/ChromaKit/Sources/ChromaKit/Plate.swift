import ChromaCore
import Foundation

/// How a program that draws its own frames keeps them, such as ChromaGlass its plate.
public struct FrameShape: Equatable, Sendable {
  public enum Kind: UInt32, Sendable { case bgra8 = 0, rgbaHalf = 1 }
  public let width, height: Int
  /// Bytes from one row to the next.
  public let row: Int
  public let kind: Kind
  /// Its colours are Display P3's, not sRGB's.
  public let isP3: Bool
  public init(width: Int, height: Int, row: Int, kind: Kind, isP3: Bool = false) {
    self.width = width
    self.height = height
    self.row = row
    self.kind = kind
    self.isP3 = isP3
  }
}

extension Pixels {
  /// The whole of a frame, from its memory, which holds `row` times `height` bytes. nil for a shape that can't be.
  public init?(_ memory: UnsafeRawPointer, _ shape: FrameShape) {
    let w = Self.width, h = Self.height
    var data = [UInt8](repeating: 0, count: w * h * 4)
    guard let width = Int32(exactly: shape.width), let height = Int32(exactly: shape.height), shape.row > 0,
      chroma_shrink(memory, width, height, shape.row, ChromaPixels(rawValue: shape.kind.rawValue), shape.isP3, &data, Int32(w), Int32(h))
    else { return nil }
    self.init(width: w, height: h, rgba: data)
  }

  /// Brought up as a camera opens for a dark room, so that a dark plate is heard: `seconds` after the one before, whose
  /// exposure is `before`, or 0 for the first. Its own comes back, 1 to 4.
  public func exposed(after seconds: Double, before: Double) -> (Pixels, exposure: Double) {
    var data = rgba
    let exposure = chroma_expose(&data, Int32(width), Int32(height), seconds, before)
    return (Pixels(width: width, height: height, rgba: data), exposure)
  }
}
