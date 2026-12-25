import Accelerate
import CoreGraphics
import CoreText
import CoreVideo
import Foundation

/// The pictures of a film: what the app shows, a picture that fills the frame, through its filter,
/// with the points and their notes on it. The picture is drawn once, and copied under the points of each frame.
public struct FilmArt: Sendable {
  public let width, height: Int
  public var style: PointStyle
  /// The one the picture was drawn with. Another needs another art, but for the frames of a video still to come.
  var filter: PictureFilter
  private let bytesPerRow: Int
  private let picture: [UInt8] // blue, green, red, nothing: rows from the top
  /// Pixels to one point of the screen that the app's sizes are made for, a phone's 402 across.
  private let scale: Double

  private static let layout = CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
  private static var space: CGColorSpace { CGColorSpace(name: CGColorSpace.sRGB)! }

  /// Both sides are made even, as a film's must be.
  public init?(_ image: CGImage, width: Int, height: Int, filter: PictureFilter = .plain, style: PointStyle = PointStyle()) {
    let w = width / 2 * 2, h = height / 2 * 2
    guard w >= 16, h >= 16 else { return nil }
    var bytes = [UInt8](repeating: 0, count: w * h * 4)
    let drawn = bytes.withUnsafeMutableBytes { place -> Bool in
      guard let context = CGContext(data: place.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: Self.space, bitmapInfo: Self.layout) else { return false }
      context.interpolationQuality = .high
      let iw = Double(image.width), ih = Double(image.height), by = max(Double(w) / iw, Double(h) / ih)
      context.draw(image, in: CGRect(x: (Double(w) - iw * by) / 2, y: (Double(h) - ih * by) / 2, width: iw * by, height: ih * by))
      return true
    }
    guard drawn else { return nil }
    self.init(bytes, w, h, filter, style)
  }

  /// One frame of a video or the camera, in the size and the look of a film that is being made.
  init?(_ frame: Frame, like last: FilmArt) {
    let w = last.width, h = last.height
    guard let bytes = Pixels.read(frame, filling: Double(w) / Double(h), w: w, h: h, order: [0, 1, 2, 3]) else { return nil }
    self.init(bytes, w, h, last.filter, last.style)
  }
  /// Black, until the first frame of a video or the camera is there.
  public init(blackWidth width: Int, height: Int, filter: PictureFilter = .plain, style: PointStyle = PointStyle()) {
    let w = max(16, width / 2 * 2), h = max(16, height / 2 * 2)
    self.init([UInt8](repeating: 0, count: w * h * 4), w, h, filter, style)
  }
  private init(_ picture: [UInt8], _ w: Int, _ h: Int, _ filter: PictureFilter, _ style: PointStyle) {
    width = w
    height = h
    bytesPerRow = w * 4
    self.filter = filter
    self.style = style
    scale = Double(min(w, h)) / 402
    self.picture = Self.filtered(picture, w, h, filter, scale)
  }

  /// The filter as the screen has it, on the processor, as the frames of a video are read.
  private static func filtered(_ picture: [UInt8], _ w: Int, _ h: Int, _ filter: PictureFilter, _ scale: Double) -> [UInt8] {
    var from = picture, to = picture
    let row = w * 4, alone = vImage_Flags(kvImageDoNotTile)
    func place(_ bytes: UnsafeMutableRawBufferPointer) -> vImage_Buffer { vImage_Buffer(data: bytes.baseAddress, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: row) }
    if filter != .plain {
      // Whole numbers of 1/4096. A row for each colour that goes in, blue first, a column for each that comes out.
      let (rows, add) = filter.colours, one = 4096.0
      var matrix = [Int16](repeating: 0, count: 16), more = [Int32](repeating: 2048, count: 4)
      for goesIn in 0..<3 { for comesOut in 0..<3 { matrix[goesIn * 4 + comesOut] = Int16((rows[2 - comesOut][2 - goesIn] * one).rounded()) } }
      for comesOut in 0..<3 { more[comesOut] += Int32((add[2 - comesOut] * 255 * one).rounded()) }
      let isDone = from.withUnsafeMutableBytes { from in to.withUnsafeMutableBytes { to in
        var a = place(from), b = place(to)
        return vImageMatrixMultiply_ARGB8888(&a, &b, matrix, Int32(one), nil, more, alone) == kvImageNoError
      } }
      if isDone { swap(&from, &to) }
    }
    if filter.blur > 0 {
      // A tent as wide as the bell curve, and of an odd number of pixels.
      let side = max(1, Int((6 * pow(filter.blur * scale, 2) + 1).squareRoot().rounded())), wide = UInt32(2 * side - 1)
      let isDone = from.withUnsafeMutableBytes { from in to.withUnsafeMutableBytes { to in
        var a = place(from), b = place(to)
        return vImageTentConvolve_ARGB8888(&a, &b, nil, 0, 0, wide, wide, nil, vImage_Flags(kvImageEdgeExtend)) == kvImageNoError
      } }
      if isDone { swap(&from, &to) }
    }
    return from
  }

  /// `buffer` has this art's size, in 32BGRA. `trails` is the film's own, and knows the frame before.
  func draw(_ points: [ScanPoint], at seconds: Double, trails: inout PointArt, into buffer: CVPixelBuffer) {
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard let base = CVPixelBufferGetBaseAddress(buffer), CVPixelBufferGetWidth(buffer) == width, CVPixelBufferGetHeight(buffer) == height else { return }
    let stride = CVPixelBufferGetBytesPerRow(buffer)
    picture.withUnsafeBytes { from in
      for row in 0..<height { memcpy(base + row * stride, from.baseAddress! + row * bytesPerRow, bytesPerRow) }
    }
    guard let context = CGContext(data: base, width: width, height: height, bitsPerComponent: 8, bytesPerRow: stride, space: Self.space, bitmapInfo: Self.layout) else { return }
    // In the screen's points, from the top, as the app draws them.
    context.translateBy(x: 0, y: Double(height))
    context.scaleBy(x: scale, y: -scale)
    let size = CGSize(width: Double(width) / scale, height: Double(height) / scale)
    for mark in trails.marks(points, in: size, at: seconds, style) { draw(mark, in: context) }
    if style.points && style.names { for point in points { name(point, in: context, size) } }
  }

  private func draw(_ mark: PointArt.Mark, in context: CGContext) {
    func circle(_ at: CGPoint, _ r: Double) -> CGRect { CGRect(x: at.x - r, y: at.y - r, width: 2 * r, height: 2 * r) }
    let colour = mark.colour.colour(mark.alpha)
    switch mark.shape {
    case .line(let points, let width):
      context.setStrokeColor(colour)
      context.setLineWidth(width)
      context.setLineJoin(.round)
      context.addLines(between: points)
      context.strokePath()
    case .dots(let points, let radius):
      context.setFillColor(colour)
      for at in points { context.addEllipse(in: circle(at, radius)) }
      context.fillPath()
    case .ring(let at, let radius, let width):
      context.setStrokeColor(colour)
      context.setLineWidth(width)
      context.strokeEllipse(in: circle(at, radius))
    case .glow(let at, let radius):
      guard let glow = CGGradient(colorsSpace: Self.space, colors: [colour, mark.colour.colour(0)] as CFArray, locations: [0, 1]) else { return }
      context.drawRadialGradient(glow, startCenter: at, startRadius: 0, endCenter: at, endRadius: radius, options: [])
    }
  }

  private func name(_ point: ScanPoint, in context: CGContext, _ size: CGSize) {
    guard let hertz = point.hertz else { return }
    let at = CGPoint(x: point.x * size.width, y: point.y * size.height)
    let words = Self.line(Note.name(hertz: hertz)), wide = CTLineGetTypographicBounds(words, nil, nil, nil)
    let above = at.y > 40
    let box = CGRect(x: min(size.width - wide - 14, max(2, at.x - wide / 2 - 6)), y: above ? at.y - 32 : at.y + 14, width: wide + 12, height: 18)
    context.addPath(CGPath(roundedRect: box, cornerWidth: 6, cornerHeight: 6, transform: nil))
    context.setFillColor(RGB.black.colour(0.7))
    context.fillPath()
    context.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
    context.textPosition = CGPoint(x: box.minX + 6, y: box.midY + 4)
    CTLineDraw(words, context)
  }

  private static func line(_ words: String) -> CTLine {
    let font = CTFontCreateWithName("Menlo-Bold" as CFString, 11, nil)
    let text = NSAttributedString(string: words, attributes: [
      NSAttributedString.Key(kCTFontAttributeName as String): font,
      NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1),
    ])
    return CTLineCreateWithAttributedString(text)
  }
}

extension RGB {
  func colour(_ alpha: Double) -> CGColor { CGColor(srgbRed: red, green: green, blue: blue, alpha: alpha) }
}
