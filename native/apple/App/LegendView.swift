import ChromaKit
import SwiftUI

/// What the sound means, on the picture while it plays. It closes to a button, and a touch beside
/// its two buttons goes through to the picture.
struct LegendView: View {
  @Environment(Synth.self) private var synth
  /// The screen is too low to start with the legend open: a phone on its side.
  let isLow: Bool

  var body: some View {
    if synth.shows.legend ?? !isLow { card } else {
      Button { synth.shows.legend = true } label: {
        Image(systemName: "music.quarternote.3").font(.body).foregroundStyle(.white).frame(width: 44, height: 44).background(back, in: Circle())
      }
      .buttonStyle(.plain).accessibilityLabel("Show what the sound means").accessibilityIdentifier("legend-open")
    }
  }

  private var back: Color { .panel.opacity(0.88) }

  private var card: some View {
    let legend = synth.legend
    return HStack(spacing: 12) {
      if legend.kind == .wheel { NoteWheel(arcs: synth.colourCircle.arcs, isEven: synth.colourCircle.isEven).allowsHitTesting(false) }
      if legend.kind == .ramp { Ramp(trait: legend.trait).allowsHitTesting(false) }
      VStack(alignment: .leading, spacing: 2) {
        Text(legend.pitch).font(.subheadline.weight(.semibold)).padding(.trailing, 32).allowsHitTesting(false).accessibilityIdentifier("legend-pitch")
        Text(legend.loud).font(.subheadline).foregroundStyle(.white.opacity(0.8)).allowsHitTesting(false)
        names
      }
      .fixedSize(horizontal: false, vertical: true)
    }
    .foregroundStyle(.white)
    .padding(.horizontal, 12).padding(.vertical, 8)
    .background { RoundedRectangle(cornerRadius: 18).fill(back).strokeBorder(.white.opacity(0.14)).allowsHitTesting(false) }
    .overlay(alignment: .topTrailing) {
      Button("Close the legend", systemImage: "xmark") { synth.shows.legend = false }
        .labelStyle(.iconOnly).buttonStyle(.plain).foregroundStyle(.white.opacity(0.8)).frame(width: 44, height: 44).contentShape(Rectangle()).accessibilityIdentifier("legend-close")
    }
    .accessibilityElement(children: .contain).accessibilityLabel("What the sound means")
  }

  private var names: some View {
    Button { synth.shows.names.toggle() } label: {
      Label("Note names", systemImage: synth.shows.names ? "checkmark.circle.fill" : "circle").font(.subheadline).frame(minHeight: 44).contentShape(Rectangle())
    }
    .buttonStyle(.plain).accessibilityAddTraits(synth.shows.names ? .isSelected : []).accessibilityIdentifier("legend-names")
  }
}

/// The colour circle as the points read it, each note on the colours that play it.
private struct NoteWheel: View {
  let arcs: [Legend.Arc], isEven: Bool

  var body: some View {
    Canvas { context, size in
      let middle = CGPoint(x: size.width / 2, y: size.height / 2), outer = size.width / 2, inner = outer * 0.54
      func angle(_ turn: Double) -> Angle { .radians((turn - 0.25) * 2 * .pi) }
      func spot(_ turn: Double, _ r: Double) -> CGPoint { CGPoint(x: middle.x + cos(angle(turn).radians) * r, y: middle.y + sin(angle(turn).radians) * r) }
      let tints = 48.0
      for k in 0..<Int(tints) {
        let slice = Path { path in
          path.addArc(center: middle, radius: outer, startAngle: angle(Double(k) / tints), endAngle: angle((Double(k) + 1.15) / tints), clockwise: false)
          path.addArc(center: middle, radius: inner, startAngle: angle((Double(k) + 1.15) / tints), endAngle: angle(Double(k) / tints), clockwise: true)
          path.closeSubpath()
        }
        context.fill(slice, with: .color(Color(Legend.colour(turn: (Double(k) + 0.5) / tints, isEven: isEven))))
      }
      for arc in arcs {
        if arcs.count > 1 { context.stroke(Path { $0.addLines([spot(arc.from, inner), spot(arc.from, outer)]) }, with: .color(.panel), lineWidth: 1.5) }
        context.draw(Text(arc.name).font(.system(size: arcs.count > 8 ? 10 : 13, weight: .bold)).foregroundStyle(.black), at: spot((arc.from + arc.to) / 2, outer * 0.77))
      }
    }
    .frame(width: 96, height: 96)
    .accessibilityElement().accessibilityLabel("Colour wheel of notes: \(arcs.map(\.name).joined(separator: ", "))")
  }
}

/// Low to high along what sets the pitch. It stands upright when that is height.
private struct Ramp: View {
  let trait: String

  var body: some View {
    let isUpright = trait == "y" || trait == "height", high = trait == "height" ? "high" : "low", low = trait == "height" ? "low" : "high"
    Group {
      if isUpright {
        VStack(spacing: 4) { Text(high); bar(.top, .bottom).frame(width: 12); Text(low) }.frame(width: 40, height: 96)
      } else {
        VStack(spacing: 4) { bar(.leading, .trailing).frame(height: 12); HStack { Text("low"); Spacer(); Text("high") } }.frame(width: 96)
      }
    }
    .font(.caption2).foregroundStyle(.white.opacity(0.8)).accessibilityHidden(true)
  }
  private func bar(_ from: UnitPoint, _ to: UnitPoint) -> some View {
    Capsule().fill(LinearGradient(colors: colours, startPoint: from, endPoint: to)).strokeBorder(.white.opacity(0.25))
  }
  private var colours: [Color] {
    let dark = Color(red: 0.16, green: 0.16, blue: 0.19)
    return switch trait {
    case "hue": (0...12).map { Color(Legend.colour(turn: Double($0) / 12, isEven: true)) }
    case "brightness", "lightness": [.black, .white]
    case "saturation": [.gray, .play]
    case "height": [.lilac, dark]
    default: [dark, .lilac]
    }
  }
}

/// Something on the picture that no note's name may lie on.
struct KeepsClear: ViewModifier {
  @Environment(Synth.self) private var synth
  let name: String

  func body(content: Content) -> some View {
    content
      .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { synth.clear[name] = $0 }
      .onDisappear { synth.clear[name] = nil }
  }
}
