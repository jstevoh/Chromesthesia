import CoreGraphics
import Foundation

/// A new picture each time: a field of plasma, one of six figures over it, a little colour fringe
/// and darker corners. It is the web's (src/art/generated.ts), drawn from the same chances in the
/// same order, so that the two can be held next to each other (check:native-art).
public enum GeneratedArt {
  /// One that nobody has seen, made away from the main thread: it takes a moment.
  public static func new() async -> sending CGImage? { draw() }

  /// A square picture. `chance` gives numbers from 0 up to 1.
  public static func draw(size: Int = 1280, by chance: @escaping () -> Double = { .random(in: 0..<1) }) -> CGImage? {
    guard let canvas = Canvas(size) else { return nil }
    let colours = palettes[Int(chance() * Double(palettes.count))].compactMap(RGB.init(hex:))
    let brush = Brush(canvas: canvas, colours: colours, chance: chance)
    let turned = brush.plasma()
    switch Int(chance() * 6) {
    case 0: brush.spirals()
    case 1: brush.rings(turned)
    case 2: brush.kaleidoscope()
    case 3: brush.curves()
    case 4: brush.mandala()
    default: brush.wormhole()
    }
    brush.finish()
    return canvas.opaque()
  }

  private static let palettes = [
    ["#ff0080", "#ff00ff", "#8000ff", "#0080ff", "#00ffff", "#00ff80"],
    ["#ff3300", "#ff9900", "#ffff00", "#33ff00", "#00ffcc", "#0033ff"],
    ["#ff006e", "#ff4dff", "#4dffff", "#ffff4d", "#ff4d4d", "#4dff4d"],
    ["#0affef", "#f72585", "#7209b7", "#3a86ff", "#ffbe0b", "#fb5607"],
    ["#39ff14", "#ff073a", "#0ff0fc", "#ff6eff", "#fff01f", "#ff6600"],
    ["#fe019a", "#bc13fe", "#05ffa1", "#01ff07", "#ffe800", "#ff6900"],
    ["#ff124f", "#ff00a0", "#fe75fe", "#7a04eb", "#120458", "#00d4ff"],
  ]

  /// The web's canvas: 512 units a side, counted from the top left, whatever its pixels.
  private struct Canvas {
    static let units = 512.0
    let context: CGContext
    let size: Int

    init?(_ size: Int) {
      guard size >= 16, let space = CGColorSpace(name: CGColorSpace.sRGB),
        let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
      self.context = context
      self.size = size
      context.interpolationQuality = .high
      context.scaleBy(x: Double(size) / Self.units, y: -Double(size) / Self.units)
      context.translateBy(x: 0, y: -Self.units)
    }

    /// Puts pixels in place of all there is. They are made at 512 a side: what is in them has no
    /// edges, and more would only take longer.
    func put(_ pixel: (Double, Double) -> (red: Double, green: Double, blue: Double, alpha: Double)) {
      let side = Int(Self.units)
      var bytes = [UInt8](repeating: 0, count: side * side * 4)
      for y in 0..<side {
        for x in 0..<side {
          let one = pixel(Double(x), Double(y)), at = (y * side + x) * 4
          for (nth, value) in [one.red, one.green, one.blue].enumerated() { bytes[at + nth] = UInt8(min(255, max(0, value * one.alpha / 255)).rounded()) }
          bytes[at + 3] = UInt8(one.alpha)
        }
      }
      guard let space = context.colorSpace, let from = CGDataProvider(data: Data(bytes) as CFData),
        let image = CGImage(width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4, space: space, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: from, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
      else { return }
      context.saveGState()
      context.setBlendMode(.copy)
      context.setAlpha(1)
      draw(image)
      context.restoreGState()
    }

    /// An image over the whole, moved by so many units to the right and down.
    func draw(_ image: CGImage, right: Double = 0, down: Double = 0) {
      context.saveGState()
      context.translateBy(x: right, y: Self.units + down)
      context.scaleBy(x: 1, y: -1)
      context.draw(image, in: CGRect(x: 0, y: 0, width: Self.units, height: Self.units))
      context.restoreGState()
    }

    /// On black, as it is seen.
    func opaque() -> CGImage? {
      guard let image = context.makeImage(), let space = context.colorSpace,
        let whole = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
      let all = CGRect(x: 0, y: 0, width: size, height: size)
      whole.setFillColor(RGB.black.colour(1))
      whole.fill(all)
      whole.draw(image, in: all)
      return whole.makeImage()
    }
  }

  private struct Brush {
    let canvas: Canvas
    let colours: [RGB]
    let chance: () -> Double
    private var context: CGContext { canvas.context }
    private let size = Canvas.units, turn = 2 * Double.pi

    init(canvas: Canvas, colours: [RGB], chance: @escaping () -> Double) {
      self.canvas = canvas
      self.colours = colours
      self.chance = chance
    }

    private func colour() -> RGB { colours[Int(chance() * Double(colours.count))] }
    /// A colour that is gone at the end of a gradient: the web's `transparent` is a black one.
    private func gradient(_ stops: [(Double, RGB?)]) -> CGGradient? {
      CGGradient(colorsSpace: context.colorSpace, colors: stops.map { $0.1?.colour(1) ?? RGB.black.colour(0) } as CFArray, locations: stops.map { CGFloat($0.0) })
    }
    private func stroke(_ points: [CGPoint]) {
      context.beginPath()
      context.addLines(between: points)
      context.strokePath()
    }

    /// Returns how far its colours are turned round the circle, in degrees.
    func plasma() -> Double {
      let seed = chance() * 100, f1 = 3 + chance() * 8, f2 = 2 + chance() * 6, f3 = 4 + chance() * 10, turned = chance() * 360
      let middleX = 0.5 - sin(seed * 0.1) * 0.3, middleY = 0.5 - cos(seed * 0.1) * 0.3
      canvas.put { x, y in
        let nx = x / size, ny = y / size
        let far = ((nx - middleX) * (nx - middleX) + (ny - middleY) * (ny - middleY)).squareRoot()
        let v = (sin(nx * f1 + seed) + sin(ny * f2 + seed * 0.7) + sin((nx + ny) * f3 * 0.5 + seed * 1.3) + sin(far * f1 * 2.5 + seed)) / 4
        let hue = ((v + 1) * 180 + turned).truncatingRemainder(dividingBy: 360) / 60, sat = 0.8 + v * 0.2, light = 0.35 + abs(v) * 0.35
        let q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat, p = 2 * light - q
        func part(_ place: Double) -> Double {
          let t = (place / 6).truncatingRemainder(dividingBy: 1)
          if t < 1 / 6 { return (p + (q - p) * 6 * t) * 255 }
          if t < 1 / 2 { return q * 255 }
          return t < 2 / 3 ? (p + (q - p) * (2 / 3 - t) * 6) * 255 : p * 255
        }
        return (part(hue + 2), part(hue), part(hue + 4), 255)
      }
      context.setBlendMode(.screen)
      return turned
    }

    func spirals() {
      var burst = 0
      while burst < 4 + Int(chance() * 4) { // asked again each time round, as on the web
        burst += 1
        let cx = chance() * size, cy = chance() * size, arms = 3 + Int(chance() * 7), turns = 2 + chance() * 5
        let glow = gradient([(0, colour()), (0.5, colour()), (1, nil)])
        context.saveGState()
        context.setAlpha(0.4 + chance() * 0.4)
        for arm in 0..<arms {
          context.setStrokeColor(colour().colour(1))
          context.setLineWidth(1 + chance() * 6)
          stroke((0..<300).map { step in
            let t = Double(step) / 300, angle = Double(arm) / Double(arms) * turn + t * turn * turns, r = t * size * 0.48
            return CGPoint(x: cx + cos(angle) * r, y: cy + sin(angle) * r)
          })
        }
        context.setAlpha(0.15)
        let middle = CGPoint(x: cx, y: cy)
        if let glow { context.drawRadialGradient(glow, startCenter: middle, startRadius: 0, endCenter: middle, endRadius: size * 0.5, options: []) }
        context.restoreGState()
      }
    }

    func rings(_ turned: Double) {
      let centres = (0..<(3 + Int(chance() * 4))).map { _ in (x: chance() * size, y: chance() * size, f: 8 + chance() * 30) }
      canvas.put { x, y in
        var v = 0.0
        for one in centres { v += sin(((x - one.x) * (x - one.x) + (y - one.y) * (y - one.y)).squareRoot() / size * one.f * turn) }
        v = (v / Double(centres.count) + 1) / 2
        let hue = (v * 1080 + turned).truncatingRemainder(dividingBy: 360) / 360
        func part(_ aside: Double) -> Double { sin((hue + aside) * turn) * 127 + 128 }
        return (part(0), part(0.333), part(0.667), (v * 180 + 40).rounded(.down))
      }
    }

    func kaleidoscope() {
      let segments = (2 + Int(chance() * 5)) * 2
      context.saveGState()
      context.translateBy(x: size / 2, y: size / 2)
      for segment in 0..<segments {
        context.saveGState()
        context.rotate(by: Double(segment) / Double(segments) * turn)
        context.setAlpha(0.5 + chance() * 0.4)
        var i = 0
        while i < 8 + Int(chance() * 12) {
          let t = Double(i) / 12, r1 = t * size * 0.5, r2 = (t + 0.1) * size * 0.5
          let a1 = turn / Double(segments) * chance(), a2 = a1 + turn / Double(segments) * (0.5 + chance() * 0.5)
          i += 1
          guard let glow = gradient([(0, colour()), (1, nil)]) else { continue }
          context.saveGState()
          context.beginPath()
          context.move(to: .zero)
          context.addArc(center: .zero, radius: r2, startAngle: a1, endAngle: a2, clockwise: false)
          context.closePath()
          context.clip()
          context.drawRadialGradient(glow, startCenter: .zero, startRadius: r1, endCenter: .zero, endRadius: r2, options: .drawsBeforeStartLocation)
          context.restoreGState()
        }
        context.restoreGState()
      }
      context.restoreGState()
    }

    func curves() {
      let pairs = [(3.0, 2.0), (5, 4), (7, 6), (8, 7), (5, 3), (11, 8)], (across, down) = pairs[Int(chance() * Double(pairs.count))], layers = 18 + Int(chance() * 20)
      for layer in 0..<layers {
        let t = Double(layer) / Double(layers), phase = chance() * turn, r = (0.1 + t * 0.8) * size * 0.5
        context.setStrokeColor(colour().colour(1))
        context.setLineWidth(1 + (1 - t) * 8)
        context.setAlpha(0.25 + chance() * 0.5)
        stroke((0...500).map { step in
          let at = Double(step) / 500 * turn
          return CGPoint(x: size / 2 + sin(across * at + phase) * r, y: size / 2 + sin(down * at) * r)
        })
      }
    }

    func mandala() {
      let rings = 5 + Int(chance() * 5)
      for ring in 1...rings {
        let petals = ring * (3 + Int(chance() * 3)), r = Double(ring) / Double(rings) * size * 0.47
        for petal in 0..<petals {
          let angle = Double(petal) / Double(petals) * turn, middle = CGPoint(x: size / 2 + cos(angle) * r, y: size / 2 + sin(angle) * r)
          let glow = gradient([(0, colour()), (0.6, colour()), (1, nil)])
          context.setAlpha(0.3 + chance() * 0.45)
          if let glow { context.drawRadialGradient(glow, startCenter: middle, startRadius: 0, endCenter: middle, endRadius: r * 0.45, options: []) }
        }
      }
    }

    func wormhole() {
      let cx = size * (0.3 + chance() * 0.4), cy = size * (0.3 + chance() * 0.4), twist = (chance() - 0.5) * 4
      for i in stride(from: 60, to: 0, by: -1) {
        let t = Double(i) / 60, r = t * size * 0.48
        context.saveGState()
        context.translateBy(x: cx, y: cy)
        context.rotate(by: t * twist)
        context.scaleBy(x: 1, y: 0.4 + chance() * 0.6)
        _ = (colour(), colour()) // the web makes a gradient here and leaves it
        context.setStrokeColor(colour().colour(1))
        context.setLineWidth(2 + chance() * 8)
        context.setAlpha(0.2 + chance() * 0.5)
        context.strokeEllipse(in: CGRect(x: -r, y: -r, width: 2 * r, height: 2 * r))
        context.restoreGState()
      }
    }

    /// The fringe, then the corners.
    func finish() {
      if let copy = context.makeImage() {
        context.setBlendMode(.screen)
        context.setAlpha(0.25)
        canvas.draw(copy, right: -4, down: 2)
        canvas.draw(copy, right: 4, down: -2)
      }
      context.setBlendMode(.normal)
      context.setAlpha(0.55)
      let middle = CGPoint(x: size / 2, y: size / 2)
      if let corners = gradient([(0, nil), (1, .black)]) {
        context.drawRadialGradient(corners, startCenter: middle, startRadius: size * 0.15, endCenter: middle, endRadius: size * 0.75, options: .drawsAfterEndLocation)
      }
    }
  }
}
