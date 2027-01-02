import ChromaKit
import SwiftUI

/// The controls, a page at a time. Each one's name is the web app's, and its key the saved patch's.
struct SoundControls: View {
  enum Page: String, CaseIterable { case sound = "Sound", scan = "Scan", effects = "Effects", drone = "Drone", steps = "Steps", midi = "MIDI" }
  /// How wide they stand beside the picture.
  #if os(macOS)
  static let broad = 390.0
  #else
  static let broad = 360.0
  #endif
  @Environment(Synth.self) private var synth
  @Binding var page: Page
  /// The plug-in has no MIDI page: its host sees to that.
  var pages = Page.allCases

  var body: some View {
    VStack(spacing: 0) {
      Group {
        #if os(macOS)
        PageTabs(page: $page, pages: pages)
        #else
        Picker("Controls", selection: $page) { ForEach(pages, id: \.self) { Text($0.rawValue).tag($0) } }.pickerStyle(.segmented).labelsHidden()
        #endif
      }
      .padding(.horizontal, 20).padding(.vertical, 8)
      Form {
        Group {
          switch page {
          case .sound: scanner
          case .scan:
            // A score is read by a line from side to side, and has no points to move.
            if synth.mode == "score" { Section { Text("A score is read by a line, not by points. Choose another sound mode on the Sound page to move points over the picture.").foregroundStyle(.secondary) } }
            else { PathControls() }
          case .effects: EffectControls()
          case .drone: DroneControls()
          case .steps: SequencerControls()
          case .midi: MidiControls()
          }
        }
        .listRowBackground(Color.row)
      }
      .formStyle(.grouped)
      .scrollContentBackground(.hidden)
      .id(page) // each page opens at its top
    }
    .background(Color.panel)
    .modifier(PathNaming())
  }

  @ViewBuilder private var scanner: some View {
    let mode = synth.mode
    ModeControls()
    if mode == "score" { // it has sines of its own, and no points
      Section("Sound") { Dial("Volume", "volume", 0...1, .percent) }
    } else { points(mode) }
  }

  @ViewBuilder private func points(_ mode: String) -> some View {
    Section("Sound") {
      Dial("Volume", "volume", 0...1, .percent)
      Dial("Glide", "glide", 0.005...1, .seconds)
      Dial("Brightness", "cutoffMod", 0...8000, .hertz)
      Dial("Resonance", "qMod", 0...30, .plain)
      Dial("Light needed for a note", "triggerThreshold", 0...1, .percent)
    }
    Section("Pitch") {
      Dial("Lowest", "baseFreq", 20...1000, .hertz)
      Dial("Range", "freqRange", 0...2000, .hertz)
      Toggle("Keep to a scale", isOn: synth.toggle("isScaleLocked"))
      Choice("Scale", "scaleName")
      Picker("Root", selection: synth.choice("rootNoteIndex")) { ForEach(Note.names.indices, id: \.self) { Text(Note.names[$0]).tag($0) } }.tint(.lilac)
      Choice("Spacing", "pitchMode")
    }
    Section {
      Toggle("Hear edges and texture", isOn: synth.hearsSurface)
      Trait("Pitch", "voiceMappings.frequency")
      Trait("Loudness", "voiceMappings.amplitude")
      Trait("Filter", "voiceMappings.cutoff")
      Trait("Resonance", "voiceMappings.q")
      Trait("Left to right", "voiceMappings.pan")
      Trait("Attack", "voiceMappings.attack")
      Trait("Decay", "voiceMappings.decay")
      Trait("Sustain", "voiceMappings.sustain")
      Trait("Release", "voiceMappings.release")
    } header: { Text("Picture to Sound") } footer: {
      Text("With edges and texture, sharp edges open the filter, rough places resonate, and large areas let their notes last.")
    }
    Section("Voices") {
      Points()
      if mode == "points" { Choice("Wave", "voiceWaveShapes") }
      Toggle("Play on change", isOn: synth.toggle("playOnChange"))
      Toggle("Play on motion", isOn: synth.toggle("playOnMotion"))
      if synth.toggle("playOnMotion").wrappedValue {
        Text(synth.picture.live == nil ? "For a video or the camera: a point plays when something moves under it. A photo plays as usual." : "A point plays when something moves under it.")
          .font(.caption).foregroundStyle(.secondary)
        Dial("Movement needed", "motionAmount", 0.02...0.5, .percent)
        Dial("Bend up and down", "motionBend", 0...12, .said { String(format: "%.1f semitones", $0) })
        Dial("Lean left and right", "motionPan", 0...1, .percent)
      }
      Dial("Attack", "adsr.attack", 0...1, .seconds)
      Dial("Release", "adsr.release", 0...4, .seconds)
    }
  }
}

struct Dial: View {
  enum Unit { case percent, seconds, hertz, pitch, times, beats, plain, cutoff, note, said((Double) -> String) }
  @Environment(Synth.self) private var synth
  let name: String, key: String, range: ClosedRange<Double>, unit: Unit
  /// For one of an effect's sliders or of a voice's: which it is, and whose, because "Mix" alone could be any.
  var nth: Int?, owner = ""
  /// Goes by octaves, not by hertz: as much of the slider for 50 to 100 as for 1000 to 2000.
  var byEar = false
  init(_ name: String, _ key: String, _ range: ClosedRange<Double>, _ unit: Unit, byEar: Bool = false) { self.name = name; self.key = key; self.range = range; self.unit = unit; self.byEar = byEar }
  init(_ name: String, _ key: String, _ range: ClosedRange<Double>, _ unit: Unit, voice: Int, byEar: Bool = false) {
    self.init(name, key, range, unit, byEar: byEar)
    nth = voice
    owner = "Voice \(voice + 1)"
  }
  /// One of many, such as a step of a voice.
  init(_ name: String, _ key: String, _ range: ClosedRange<Double>, _ unit: Unit, at nth: Int, of owner: String) {
    self.init(name, key, range, unit)
    self.nth = nth
    self.owner = owner
  }
  init(_ name: String, _ nth: Int, of slot: EffectSlot) {
    self.init(name, slot.sliders.key, 0...1, .percent)
    self.nth = nth
    owner = slot.name
  }

  var body: some View {
    let value = synth.binding(key, nth), shown = words(value.wrappedValue)
    VStack(alignment: .leading, spacing: 4) {
      HStack { Text(name); Spacer(); Text(shown).foregroundStyle(.secondary).monospacedDigit() }.accessibilityHidden(true)
      // A patch may hold more than the slider's end; the slider shows its end then.
      Slider(value: Binding { place(min(range.upperBound, max(range.lowerBound, value.wrappedValue))) } set: { value.wrappedValue = given($0) }, in: place(range.lowerBound)...place(range.upperBound)) { Text(owner.isEmpty ? name : "\(owner): \(name)") }
        .labelsHidden().accessibilityValue(shown).accessibilityIdentifier(nth.map { "\(key).\($0)" } ?? key)
    }
  }
  private func place(_ v: Double) -> Double { byEar ? log2(v) : v }
  private func given(_ place: Double) -> Double {
    if case .note = unit { return place.rounded() }
    return byEar ? exp2(place) : place
  }
  private func words(_ v: Double) -> String {
    switch unit {
    case .percent: "\(Int((v * 100).rounded())) %"
    case .seconds: v < 0.1 ? "\(Int((v * 1000).rounded())) ms" : String(format: "%.2f s", v)
    case .hertz: "\(Int(v.rounded())) Hz"
    case .pitch: String(format: "%.1f Hz, ", v) + Note.name(hertz: v)
    case .times: String(format: "%.2f×", v)
    case .beats: "\(Int(v.rounded())) BPM"
    case .plain: String(format: "%.1f", v)
    case .cutoff: v >= 0.99 ? "Open" : "\(Int((200 * pow(100, v)).rounded())) Hz" // as the engine reads it (master.cpp)
    case .note: Note.name(midi: Int(v.rounded()))
    case .said(let words): words(v)
    }
  }
}

/// How many points there are: a slider to sweep, and a stepper for one more or one fewer.
struct Points: View {
  @Environment(Synth.self) private var synth
  var body: some View {
    let count = synth.choice("voiceCount"), range = Parameter.named("voiceCount").range
    VStack(alignment: .leading, spacing: 4) {
      Stepper(value: count, in: Int(range.lowerBound)...Int(range.upperBound)) {
        HStack { Text("Points"); Spacer(); Text("\(count.wrappedValue)").foregroundStyle(.secondary).monospacedDigit() }
      }.accessibilityIdentifier("voiceCount.step")
      Slider(value: Binding { Double(count.wrappedValue) } set: { count.wrappedValue = Int($0.rounded()) }, in: range, step: 1) { Text("Points") }
        .labelsHidden().accessibilityValue("\(count.wrappedValue)").accessibilityIdentifier("voiceCount")
    }
  }
}

struct Choice: View {
  @Environment(Synth.self) private var synth
  let name: String, key: String
  init(_ name: String, _ key: String) { self.name = name; self.key = key }

  var body: some View {
    Picker(name, selection: synth.choice(key)) {
      ForEach(Array(Parameter.named(key).choices.enumerated()), id: \.offset) { Text($1.prefix(1).uppercased() + $1.dropFirst()).tag($0) }
    }
    .tint(.lilac)
  }
}

/// What in the picture sets one part of the sound, in the web's words and three of the app's own.
private struct Trait: View {
  @Environment(Synth.self) private var synth
  private static let words = ["x": "X position", "y": "Y position (down)", "height": "Height (up)", "size": "Size of the area"]
  let name: String, key: String
  init(_ name: String, _ key: String) { self.name = name; self.key = key }

  var body: some View {
    Picker(name, selection: synth.choice(key)) {
      ForEach(Array(Parameter.named(key).choices.enumerated()), id: \.offset) { Text(Self.words[$1] ?? $1.capitalized).tag($0) }
    }
    .tint(.lilac).accessibilityIdentifier(key)
  }
}

#if os(macOS)
/// The pages, side by side in whatever width there is. The Mac's own segmented control is as wide as its system likes, and
/// takes no less: about 400 points on macOS 27, where 350 are left, so that it pushed the controls out of the window.
private struct PageTabs: View {
  @Binding var page: SoundControls.Page
  let pages: [SoundControls.Page]

  var body: some View {
    HStack(spacing: 2) {
      ForEach(pages, id: \.self) { one in
        let isOn = one == page
        Button { page = one } label: {
          Text(one.rawValue).font(.system(size: 13, weight: .medium)).lineLimit(1).minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, minHeight: 26)
            .foregroundStyle(isOn ? .white : .primary)
            .background(isOn ? Color.play : .clear, in: RoundedRectangle(cornerRadius: 7))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
        #if DEBUG
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { SoundControls.tabs[one.rawValue] = $0 }
        #endif
      }
    }
    .padding(2)
    .background(.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 9))
    .accessibilityElement(children: .contain).accessibilityLabel("Controls")
  }
}

#if DEBUG
extension SoundControls {
  /// Where each page's tab stands in the window, for OpeningCheck.
  static var tabs: [String: CGRect] = [:]
}
#endif
#endif
