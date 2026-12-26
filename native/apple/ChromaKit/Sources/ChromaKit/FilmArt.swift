import CoreGraphics
import CoreText
import CoreVideo
import Foundation

/// The pictures of a film: what the app shows, a picture that fills the frame with the points and
/// their notes on it. The picture is drawn once, and copied under the points of each frame.
public struct FilmArt: Sendable {
  public let width, height: Int
  private let bytesPerRow: Int
  private let picture: [UInt8] // blue, green, red, nothing: rows from the top
  /// Pixels to one point of the screen that the app's sizes are made for, a phone's 402 across.
  private let scale: Double

  private static let layout = CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
  private static var space: CGColorSpace { CGColorSpace(name: CGColorSpace.sRGB)! }

  /// Both sides are made even, as a film's must be.
  public init?(_ image: CGImage, width: Int, height: Int) {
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
    self.init(bytes, w, h)
  }

  /// One frame of a video or the camera, in the size of a film that is being made.
  init?(_ frame: Frame, width: Int, height: Int) {
    guard let bytes = Pixels.read(frame, filling: Double(width) / Double(height), w: width, h: height, order: [0, 1, 2, 3]) else { return nil }
    self.init(bytes, width, height)
  }
  /// Black, until the first frame of a video or the camera is there.
  public init(blackWidth width: Int, height: Int) {
    let w = max(16, width / 2 * 2), h = max(16, height / 2 * 2)
    self.init([UInt8](repeating: 0, count: w * h * 4), w, h)
  }
  private init(_ picture: [UInt8], _ w: Int, _ h: Int) {
    width = w
    height = h
    bytesPerRow = w * 4
    self.picture = picture
    scale = Double(min(w, h)) / 402
  }

  /// `buffer` has this art's size, in 32BGRA.
  public func draw(_ scan: Scan, into buffer: CVPixelBuffer) {
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard let base = CVPixelBufferGetBaseAddress(buffer), CVPixelBufferGetWidth(buffer) == width, CVPixelBufferGetHeight(buffer) == height else { return }
    let stride = CVPixelBufferGetBytesPerRow(buffer)
    picture.withUnsafeBytes { from in
      for row in 0..<height { memcpy(base + row * stride, from.baseAddress! + row * bytesPerRow, bytesPerRow) }
    }
    guard let context = CGContext(data: base, width: width, height: height, bitsPerComponent: 8, bytesPerRow: stride, space: Self.space, bitmapInfo: Self.layout) else { return }
    // In the screen's points, from the top, as the app draws them (StageView).
    context.translateBy(x: 0, y: Double(height))
    context.scaleBy(x: scale, y: -scale)
    let size = CGSize(width: Double(width) / scale, height: Double(height) / scale)
    for point in scan.points { draw(point.loop, in: context, size) } // under them all
    if let playhead = scan.playhead { draw(playhead: playhead * size.width, in: context, size) }
    for point in scan.points { draw(point, beside: scan.playhead != nil, in: context, size) }
  }

  /// A bright line with a dark edge, to be seen on any picture.
  private func draw(playhead x: Double, in context: CGContext, _ size: CGSize) {
    context.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 0.35))
    context.fill(CGRect(x: x - 2, y: 0, width: 4, height: size.height))
    context.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 0.9))
    context.fill(CGRect(x: x - 1, y: 0, width: 2, height: size.height))
  }

  /// The loop that is a point's wave, in landscape mode.
  private func draw(_ loop: [SIMD2<Double>], in context: CGContext, _ size: CGSize) {
    guard let path = LoopArt.path(loop, size) else { return }
    for line in LoopArt.lines {
      context.addPath(path)
      context.setStrokeColor(CGColor(srgbRed: line.light, green: line.light, blue: line.light, alpha: line.alpha))
      context.setLineWidth(line.width)
      context.setLineJoin(.round)
      context.strokePath()
    }
  }

  /// `beside`: its name stands to the right of it, clear of the line that a score is read by.
  private func draw(_ point: ScanPoint, beside: Bool, in context: CGContext, _ size: CGSize) {
    let at = CGPoint(x: point.x * size.width, y: point.y * size.height)
    func circle(_ r: Double) -> CGRect { CGRect(x: at.x - r, y: at.y - r, width: 2 * r, height: 2 * r) }
    func white(_ alpha: Double) -> CGColor { CGColor(srgbRed: 1, green: 1, blue: 1, alpha: alpha) }
    func black(_ alpha: Double) -> CGColor { CGColor(srgbRed: 0, green: 0, blue: 0, alpha: alpha) }
    guard let hertz = point.hertz else {
      context.setStrokeColor(white(0.55))
      context.setLineWidth(1.5)
      context.strokeEllipse(in: circle(4))
      return
    }
    if let glow = CGGradient(colorsSpace: Self.space, colors: [white(0.55), white(0)] as CFArray, locations: [0, 1]) {
      context.drawRadialGradient(glow, startCenter: at, startRadius: 3, endCenter: at, endRadius: 26, options: [])
    }
    context.setFillColor(white(1))
    context.fillEllipse(in: circle(6))
    context.setStrokeColor(black(0.35))
    context.setLineWidth(1)
    context.strokeEllipse(in: circle(6))

    let words = Self.line(Note.name(hertz: hertz)), wide = CTLineGetTypographicBounds(words, nil, nil, nil)
    let above = at.y > 40
    let box = beside
      ? CGRect(x: at.x + wide + 26 > size.width ? at.x - wide - 24 : at.x + 12, y: at.y - 9, width: wide + 12, height: 18)
      : CGRect(x: min(size.width - wide - 14, max(2, at.x - wide / 2 - 6)), y: above ? at.y - 32 : at.y + 14, width: wide + 12, height: 18)
    context.addPath(CGPath(roundedRect: box, cornerWidth: 6, cornerHeight: 6, transform: nil))
    context.setFillColor(black(0.7))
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
