import AudioToolbox
import ChromaKit
import Foundation

/// A number of the engine that a host shows, moves and records. The names and ranges are those of the
/// app's sliders; what a song saves is the whole patch, not these alone.
struct Control: Sendable {
  enum Unit { case plain, percent, seconds, hertz, beats, times, cents, count }
  let parameter: Parameter
  /// The voice or the slider, or nil for all of them at once, as in the app.
  let nth: Int?
  let name: String, group: String, range: ClosedRange<Double>, unit: Unit
  /// Half of its way is half of its octaves.
  var byEar = false
  /// The names of its choices.
  var words: [String]?

  /// For good: songs hold it. The engine's id and which one of its numbers, or 255 for all.
  var address: AUParameterAddress { AUParameterAddress(parameter.id << 8 | (nth ?? 255)) }
  /// Letters, digits and _ alone.
  var identifier: String { parameter.key.replacingOccurrences(of: ".", with: "_") + (nth.map { "_\($0 + 1)" } ?? "") }
  var places: Range<Int> { nth.map { $0..<($0 + 1) } ?? 0..<parameter.count }

  init(_ group: String, _ name: String, _ key: String, _ range: ClosedRange<Double>? = nil, _ unit: Unit = .percent, nth: Int? = nil, byEar: Bool = false, words: [String]? = nil) {
    let parameter = Parameter.named(key)
    self.parameter = parameter
    self.nth = parameter.count == 1 ? 0 : nth
    self.name = name
    self.group = group
    let names = words ?? (parameter.choices.isEmpty ? nil : parameter.choices.map { $0.prefix(1).uppercased() + $0.dropFirst() })
    self.words = names
    self.range = range ?? (names.map { 0...Double($0.count - 1) } ?? parameter.range)
    self.unit = unit
    self.byEar = byEar
  }

  func said(_ value: Double) -> String {
    if let words { return words.indices.contains(Int(value)) ? words[Int(value)] : "" }
    return switch unit {
    case .plain: String(format: "%.1f", value)
    case .percent: "\(Int((value * 100).rounded())) %"
    case .seconds: value < 0.1 ? "\(Int((value * 1000).rounded())) ms" : String(format: "%.2f s", value)
    case .hertz: value < 20 ? String(format: "%.2f Hz", value) : "\(Int(value.rounded())) Hz"
    case .beats: "\(Int(value.rounded())) BPM"
    case .times: String(format: "%.2f×", value)
    case .cents: "\(Int(value.rounded())) ct"
    case .count: "\(Int(value))"
    }
  }

  static let all: [Control] = {
    let offOn = ["Off", "On"]
    var all = [
      Control("Sound", "Sound mode", "soundMode", words: ["Points", "Landscape", "Score", "Color"]), Control("Sound", "Volume", "volume"), Control("Sound", "Scanner", "isSynthMatrixEnabled", words: offOn), Control("Sound", "Scanner volume", "synthMatrixVolume"),
      Control("Sound", "Glide", "glide", 0.005...1, .seconds), Control("Sound", "Brightness", "cutoffMod", 0...15000, .hertz), Control("Sound", "Resonance", "qMod", 0...30, .plain),
      Control("Sound", "Light needed for a note", "triggerThreshold"),
      Control("Pitch", "Lowest", "baseFreq", 20...2000, .hertz, byEar: true), Control("Pitch", "Range", "freqRange", 0...4000, .hertz),
      Control("Pitch", "Keep to a scale", "isScaleLocked", words: offOn), Control("Pitch", "Scale", "scaleName"), Control("Pitch", "Root", "rootNoteIndex", words: Note.names),
      Control("Pitch", "Spacing", "pitchMode"),
      Control("Voices", "Points", "voiceCount", nil, .count), Control("Voices", "Wave", "voiceWaveShapes"), Control("Voices", "Play on change", "playOnChange", words: offOn),
      Control("Voices", "Play on motion", "playOnMotion", words: offOn), Control("Voices", "Movement needed", "motionAmount"), Control("Voices", "Bend up and down", "motionBend", nil, .plain),
      Control("Voices", "Lean left and right", "motionPan"),
      Control("Voices", "Attack", "adsr.attack", 0...10, .seconds), Control("Voices", "Decay", "adsr.decay", 0...5, .seconds), Control("Voices", "Sustain", "adsr.sustain"),
      Control("Voices", "Release", "adsr.release", 0...15, .seconds),
      Control("Scan", "Speed", "scanSpeed", 0...5, .times), Control("Scan", "Speed with the tempo", "isScanSpeedSynced", words: offOn), Control("Scan", "Size", "scanScale", 0.1...3, .times),
      Control("Scan", "Center across", "scanCenterX"), Control("Scan", "Center down", "scanCenterY"), Control("Scan", "On the beat", "isSequencerEnabled", words: offOn),
      Control("Scan", "Tempo", "bpm", 20...240, .beats), Control("Scan", "Evolution", "isEvolving", words: offOn), Control("Scan", "Evolution amount", "mutationAmount"),
      Control("Rack", "Rack voice", "rack.model"), Control("Rack", "Rack bed", "rack.bed"),
    ]
    let traits = ["x": "X position", "y": "Y position (down)", "height": "Height (up)", "size": "Size of the area"] // as in the app
    all += [("Pitch", "frequency"), ("Loudness", "amplitude"), ("Filter", "cutoff"), ("Resonance", "q"), ("Left to right", "pan"), ("Attack", "attack"), ("Decay", "decay"), ("Sustain", "sustain"), ("Release", "release")].map { name, key in
      Control("Picture to Sound", "\(name) from", "voiceMappings.\(key)", words: Parameter.named("voiceMappings.\(key)").choices.map { traits[$0] ?? $0.capitalized })
    }
    all += [
      Control("Landscape", "Reach", "landscapeReach"), Control("Landscape", "Smooth", "landscapeSmooth"),
      Control("Score", "Sweep", "scoreTime", nil, .seconds, byEar: true), Control("Score", "Sweep on the beat", "scoreSynced", words: offOn),
      Control("Score", "Direction", "scoreDirection", words: ["Left to right", "Right to left", "There and back"]), Control("Score", "Detail", "scoreDetail"),
      Control("Score", "Fade", "scoreFade", nil, .seconds, byEar: true), Control("Score", "Stereo width", "scoreWidth"),
      Control("Score", "Score lowest", "scoreLow", nil, .hertz, byEar: true), Control("Score", "Score range", "scoreOctaves", nil, .plain), Control("Score", "Rows", "scoreRows", words: ["64", "128", "256"]),
      Control("Color", "Colors", "colourCount", nil, .count), Control("Color", "Octaves between colors", "colourSpread", nil, .plain), Control("Color", "Picture in the tone", "colourTone"),
    ]
    all += (0..<6).map { Control("Color", "Color \($0 + 1)", "colourOn", nth: $0, words: offOn) }
    let rack = [("timbre", "timbre"), ("tone", "tone"), ("attack", "attack"), ("decay", "decay"), ("hold", "hold"), ("body", "body"), ("drift", "drift"), ("level", "level"), ("strum", "strum"),
      ("space", "space"), ("size", "size"), ("shimmer", "shimmer"), ("echo", "echo"), ("echoFeedback", "repeats")]
    all += rack.map { Control("Rack", "Rack \($1)", "rack.\($0)") }
    for slot in EffectSlot.all {
      all.append(Control("Effects", slot.name, slot.chooser.key, words: slot.effects.map(\.name)))
      all += (0..<slot.sliders.count).map { Control("Effects", "\(slot.name) \($0 + 1)", slot.sliders.key, nth: $0) }
    }
    all += [
      Control("Output", "Reverb", "masterReverbSend"), Control("Output", "Glue compression", "masterCompression"), Control("Output", "Saturation", "masterSaturation"),
      Control("Output", "Filter cutoff", "masterFilterCutoff"),
      Control("Drone", "Drone", "isDroneEnabled", words: offOn), Control("Drone", "Drone volume", "droneMasterVolume"),
      Control("Drone", "Drone cutoff", "droneFilterCutoff", 20...10000, .hertz, byEar: true), Control("Drone", "Drone resonance", "droneFilterResonance", 0...20, .plain),
      Control("Drone", "Drone spread", "droneSpread"), Control("Drone", "Drone saturation", "droneSaturation"), Control("Drone", "Drone reverb", "droneReverbSend"),
      Control("Drone", "Drone sub-harmonic", "droneSubAmount"), Control("Drone", "Drone LFO moves", "droneLfoTarget"), Control("Drone", "Drone LFO speed", "droneLfoFreq", 0...20, .hertz),
      Control("Drone", "Drone LFO depth", "droneLfoAmount", 0...2000, .plain),
    ]
    for voice in 0..<4 {
      all.append(Control("Drone", "Drone \(voice + 1) frequency", "droneVoices.freq", 20...2000, .hertz, nth: voice, byEar: true))
      all.append(Control("Drone", "Drone \(voice + 1) detune", "droneVoices.detune", -50...50, .cents, nth: voice))
      all.append(Control("Drone", "Drone \(voice + 1) volume", "droneVoices.volume", nth: voice))
    }
    all += [
      Control("Sequencer", "Sequencer", "isDroneSequencerEnabled", words: offOn), Control("Sequencer", "Sequencer volume", "droneSequencerOverallVolume"),
      Control("Sequencer", "Sequencer with the tempo", "droneSequencerSyncToGlobal", words: offOn), Control("Sequencer", "Swing", "droneSequencerSwing"),
      Control("Sequencer", "Generative", "isSequencerGenerative", words: offOn),
    ]
    return all
  }()
  static let byAddress = Dictionary(uniqueKeysWithValues: all.map { ($0.address, $0) })

  var made: AUParameter {
    let isSwitch = words == ["Off", "On"]
    let unit: AudioUnitParameterUnit = switch self.unit {
    case _ where isSwitch: .boolean
    case _ where words != nil: .indexed
    case .hertz: .hertz
    case .seconds: .seconds
    case .beats: .BPM
    case .cents: .cents
    case .count: .indexed // whole steps
    default: .generic
    }
    var flags: AudioUnitParameterOptions = [.flag_IsReadable, .flag_IsWritable]
    if unit != .indexed && unit != .boolean { flags.insert(.flag_CanRamp) }
    if byEar { flags.insert(.flag_DisplayLogarithmic) }
    let made = AUParameterTree.createParameter(withIdentifier: identifier, name: name, address: address, min: AUValue(range.lowerBound), max: AUValue(range.upperBound),
      unit: unit, unitName: nil, flags: flags, valueStrings: isSwitch ? nil : words, dependentParameters: nil)
    made.value = AUValue(min(range.upperBound, max(range.lowerBound, parameter.usual)))
    return made
  }
}

extension Engine {
  func value(of control: Control) -> AUValue { AUValue(self[control.parameter, control.places.lowerBound]) }
  /// From the host. It has floats and the engine doubles, so the number it was told, sent back, must not move anything:
  /// 0.8 made a float puts a point on the next pixel, and voices that differ would all become the first.
  func move(_ control: Control, to value: AUValue) {
    guard value != self.value(of: control) else { return }
    for place in control.places { self[control.parameter, place] = Double(value) }
  }
}
