import ChromaKit
import SwiftUI

/// What is seen: the points' colours, how the picture is shown, and a slow drift of both. A patch
/// keeps it, as on the web (Visual Settings).
struct LookControls: View {
  @Environment(Synth.self) private var synth
  /// The picture in small, for the filters' samples.
  @State private var sample: CGImage?
  private let columns = [GridItem(.adaptive(minimum: 120), spacing: 8)]

  var body: some View {
    @Bindable var synth = synth
    Form {
      Group {
        Section {
          Picker("Colours", selection: $synth.look.isAuto) { Text("Palette").tag(false); Text("From the picture").tag(true) }
            .pickerStyle(.segmented).labelsHidden().accessibilityIdentifier("colours")
          if synth.look.isAuto {
            Text("Each point has the opposite of the colour under it, so that it stands out.").font(.callout).foregroundStyle(.secondary)
          } else {
            LazyVGrid(columns: columns, spacing: 8) {
              if let own = synth.picture.palette { swatch("Picture’s own", own, isOn: synth.look.palette == own) { synth.look.suit(own) } }
              ForEach(Look.offered.palettes) { one in swatch(one.name, one.colours, isOn: synth.look.paletteName == one.name) { synth.look.choose(one) } }
            }
          }
        } header: { Text("Colours of the points") }

        Section {
          LazyVGrid(columns: columns, spacing: 8) { ForEach(PictureFilter.all) { filter($0) } }
        } header: { Text("Picture") } footer: { hint("Only what you see. The points still play the picture as it is.") }

        Section {
          Toggle("Show the points", isOn: $synth.shows.points)
          if synth.shows.points {
            Toggle("Lines between them", isOn: $synth.shows.lines)
            Toggle("Note names", isOn: $synth.shows.names)
          }
          Dial("Size", "scanPointSize", 1...30, .plain)
        } header: { Text("Points") } footer: { hint("A larger point is heard too: it plays the average of what it covers.") }

        Section {
          Toggle("Drift", isOn: $synth.look.drifts)
          if synth.look.drifts {
            VStack(alignment: .leading, spacing: 4) {
              HStack { Text("How fast"); Spacer(); Text(percent).foregroundStyle(.secondary).monospacedDigit() }.accessibilityHidden(true)
              Slider(value: $synth.look.drift, in: 0...1) { Text("How fast it drifts") }.labelsHidden().accessibilityValue(percent)
            }
          }
        } footer: { hint("While it plays, the colours wander, and now and then the picture is shown another way.") }
      }
      .listRowBackground(Color.row)
    }
    .formStyle(.grouped)
    .scrollContentBackground(.hidden)
    .background(Color.panel)
    .task(id: synth.picture.id) { sample = synth.picture.image(for: 1).flatMap(Self.small) }
  }

  private var percent: String { "\(Int((synth.look.drift * 100).rounded())) %" }
  private func hint(_ text: String) -> some View { Text(text).font(.caption).foregroundStyle(.secondary) }

  private func swatch(_ name: String, _ colours: [RGB], isOn: Bool, choose: @escaping () -> Void) -> some View {
    tile(name, isOn: isOn, choose: choose) {
      HStack(spacing: 0) { ForEach(Array(colours.enumerated()), id: \.offset) { Color($1) } }.frame(height: 12).clipShape(Capsule())
    }
    .accessibilityIdentifier("palette-\(name)")
  }
  private func filter(_ one: PictureFilter) -> some View {
    tile(one.name, isOn: synth.look.filter == one, choose: { synth.look.filter = one }) {
      Group {
        if let sample { Image(decorative: sample, scale: 1).resizable().scaledToFill() }
        else { LinearGradient(colors: [.indigo, .pink, .orange, .yellow, .teal], startPoint: .topLeading, endPoint: .bottomTrailing) }
      }
      .frame(maxWidth: .infinity).frame(height: 44).modifier(Filtered(filter: one)).clipShape(RoundedRectangle(cornerRadius: 6))
    }
    .accessibilityIdentifier("filter-\(one.id)")
  }
  private func tile(_ name: String, isOn: Bool, choose: @escaping () -> Void, @ViewBuilder _ sample: () -> some View) -> some View {
    Button(action: choose) {
      VStack(alignment: .leading, spacing: 6) {
        // Out of VoiceOver's way. SwiftUI makes a decorative image an element of its own once the view is drawn again,
        // here larger than its place, and half the filters did not answer after a palette was chosen (iPadOS 26).
        sample().accessibilityHidden(true)
        Text(name).font(.callout).lineLimit(1).minimumScaleFactor(0.8)
      }
      .padding(8).frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
      .background(.white.opacity(isOn ? 0.14 : 0.05), in: RoundedRectangle(cornerRadius: 10))
      .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(isOn ? Color.lilac : .clear, lineWidth: 2))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain).modifier(LookTrial(choose: choose)).accessibilityLabel(name).accessibilityAddTraits(isOn ? .isSelected : [])
  }

  /// 240 pixels a side of the middle of it: six samples of a whole picture would be drawn at each scroll.
  private static func small(_ image: CGImage) -> CGImage? {
    let side = 240, by = Double(side) / Double(min(image.width, image.height)), w = Double(image.width) * by, h = Double(image.height) * by
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
      let context = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
    context.interpolationQuality = .medium
    context.draw(image, in: CGRect(x: (Double(side) - w) / 2, y: (Double(side) - h) / 2, width: w, height: h))
    return context.makeImage()
  }
}

private struct LookTrial: ViewModifier {
  let choose: () -> Void
  @ViewBuilder func body(content: Content) -> some View {
    if UserDefaults.standard.integer(forKey: "lookTrial") == 1 { content.accessibilityElement(children: .ignore).accessibilityAddTraits(.isButton).accessibilityAction { choose() } } else { content }
  }
}

/// Shows a picture through its filter, in the order and with the numbers that a film uses (FilmArt.swift).
struct Filtered: ViewModifier {
  let filter: PictureFilter

  @ViewBuilder func body(content: Content) -> some View {
    if filter == .plain { content } else { filtered(content) } // six filters that do nothing would still be drawn
  }
  private func filtered(_ content: Content) -> some View {
    content
      .hueRotation(.degrees(filter.hue))
      .contrast(filter.contrast)
      .colorMultiply(Color(white: filter.light))
      .saturation(filter.saturation)
      .colorMultiply(Color(red: filter.tint[0], green: filter.tint[1], blue: filter.tint[2]))
      .blur(radius: filter.blur, opaque: true)
  }
}

extension Color {
  init(_ colour: RGB) { self.init(red: colour.red, green: colour.green, blue: colour.blue) }
}
