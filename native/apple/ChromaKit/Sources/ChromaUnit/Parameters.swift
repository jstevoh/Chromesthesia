import AudioToolbox
import ChromaKit

extension Control {
  /// As a host has it.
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
