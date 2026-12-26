// A host of a few lines, for plug-in.sh: it finds the plug-in in the system's list, as Logic does, runs it in a process of
// its own, holds a key, moves the controls, opens its window wide and narrow, and leaves a picture of each in the folder it is given.
// With a name after the folder it only makes the App Store's picture of the plug-in, called that (store-pictures.sh).
import AVFoundation
import AppKit
import CoreAudioKit

@MainActor func said(_ what: String, _ isRight: Bool) {
  print("\(isRight ? "ok   " : "FAIL ") \(what)")
  if !isRight { Told.isGood = false }
}
@MainActor enum Told { static var isGood = true }

/// Half a second in blocks of 512, and the loudest sample.
@MainActor func most(_ unit: AUAudioUnit, from start: inout Double) throws -> Float {
  let format = unit.outputBusses[0].format, block = unit.renderBlock
  guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 512) else { return 0 }
  var most: Float = 0
  for _ in 0..<Int(format.sampleRate / 1024) {
    var flags = AudioUnitRenderActionFlags(), stamp = AudioTimeStamp()
    stamp.mSampleTime = start
    stamp.mFlags = .sampleTimeValid
    buffer.frameLength = 512
    let status = block(&flags, &stamp, 512, 0, buffer.mutableAudioBufferList, nil)
    guard status == noErr else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    for side in 0..<Int(format.channelCount) { for k in 0..<512 { most = max(most, abs(buffer.floatChannelData![side][k])) } }
    start += 512
  }
  return most
}

@MainActor func picture(of window: NSWindow, _ name: String) async throws {
  try await Task.sleep(for: .seconds(4))
  let shot = Process()
  shot.executableURL = URL(filePath: "/usr/sbin/screencapture")
  shot.arguments = ["-x", "-o", "-l\(window.windowNumber)", "\(CommandLine.arguments[1])/\(name).png"]
  try shot.run()
  shot.waitUntilExit()
}

/// Four numbers in quick turn for every control, for 20 s, as auval sets them: the last must stay. Away from the main thread.
func quickNumbers(_ kind: AudioComponentDescription) async throws -> (rounds: Int, wrong: [String]) {
  let whole = try await AVAudioUnit.instantiate(with: kind, options: .loadOutOfProcess), unit = whole.audioUnit
  func check(_ status: OSStatus) throws { if status != noErr { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) } }
  var size: UInt32 = 0
  try check(AudioUnitGetPropertyInfo(unit, kAudioUnitProperty_ParameterList, kAudioUnitScope_Global, 0, &size, nil))
  var ids = [AudioUnitParameterID](repeating: 0, count: Int(size) / MemoryLayout<AudioUnitParameterID>.size)
  try check(AudioUnitGetProperty(unit, kAudioUnitProperty_ParameterList, kAudioUnitScope_Global, 0, &ids, &size))
  let ends = try ids.map { id in
    var info = AudioUnitParameterInfo(), size = UInt32(MemoryLayout<AudioUnitParameterInfo>.size)
    try check(AudioUnitGetProperty(unit, kAudioUnitProperty_ParameterInfo, kAudioUnitScope_Global, id, &info, &size))
    return (low: info.minValue, high: info.maxValue, inSteps: info.unit == .indexed || info.unit == .boolean)
  }
  var rounds = 0, wrong: [String] = []
  let end = ContinuousClock.now + .seconds(20)
  while ContinuousClock.now < end {
    rounds += 1
    var last: [Float] = []
    for (id, its) in zip(ids, ends) {
      let any = Float.random(in: its.low...its.high), value = its.inSteps ? any.rounded() : any
      for one in [its.high, its.low, its.high, value] { try check(AudioUnitSetParameter(unit, id, kAudioUnitScope_Global, 0, one, 0)) }
      last.append(value)
    }
    try await Task.sleep(for: .milliseconds(50))
    for (k, id) in ids.enumerated() {
      var now: Float = 0
      try check(AudioUnitGetParameter(unit, id, kAudioUnitScope_Global, 0, &now))
      if abs(now - last[k]) > 0.001 * max(1, abs(last[k])) { wrong.append("\(id): \(last[k]) became \(now)") }
    }
  }
  return (rounds, wrong)
}

@MainActor func forTheStore(_ name: String) async throws {
  let unit = try await AUAudioUnit.instantiate(with: kind, options: .loadOutOfProcess)
  try unit.allocateRenderResources()
  let view: NSViewController? = await withCheckedContinuation { done in unit.requestViewController { done.resume(returning: $0) } }
  guard let view else { return said("it has a window", false) }
  let size = NSRect(x: 60, y: 60, width: 1180, height: 730), window = NSWindow(contentRect: size, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
  window.title = "Chromesthesia"
  window.appearance = NSAppearance(named: .darkAqua)
  let room = NSView(frame: NSRect(origin: .zero, size: size.size))
  window.contentView = room
  view.view.frame = room.bounds
  view.view.autoresizingMask = [.width, .height]
  room.addSubview(view.view)
  NSApplication.shared.activate(ignoringOtherApps: true)
  window.makeKeyAndOrderFront(nil)
  try await Task.sleep(for: .seconds(3))
  // It moves only as sound is asked of it, and so stands still for the picture with its notes sounding.
  var at = 0.0
  unit.scheduleMIDIEventBlock?(AUEventSampleTimeImmediate, 0, 3, [0x90, 57, 100])
  for _ in 0..<8 { _ = try most(unit, from: &at) }
  try await picture(of: window, name)
}

func code(_ s: String) -> OSType { s.utf8.reduce(0) { $0 << 8 | OSType($1) } }
let kind = AudioComponentDescription(componentType: code("aumu"), componentSubType: code("Chrm"), componentManufacturer: code("OmBr"), componentFlags: 0, componentFlagsMask: 0)

@MainActor func use() async throws {
  let found = AVAudioUnitComponentManager.shared().components(matching: kind)
  said("in the system's list: \(found.map { "\($0.manufacturerName): \($0.name) \($0.versionString)" })", found.count == 1)
  let unit = try await AUAudioUnit.instantiate(with: kind, options: .loadOutOfProcess)
  said("\(unit.parameterTree?.allParameters.count ?? 0) controls, \(unit.factoryPresets?.count ?? 0) presets, \(Int((unit.latency * 1000).rounded())) ms late", (unit.parameterTree?.allParameters.count ?? 0) > 100)

  said("its preset is \(unit.currentPreset.map { "\($0.number) \($0.name)" } ?? "none")", unit.currentPreset != nil)
  let state = unit.fullState ?? [:]
  said("a song holds it: \(state.keys.sorted())", state["chromesthesia-sound"] != nil)
  unit.fullState = state
  let own = AUAudioUnitPreset()
  own.number = -1
  own.name = "Mine"
  unit.currentPreset = own
  said("a host may name what plays", unit.currentPreset?.name == "Mine" && unit.fullState?["chromesthesia-sound"] != nil)

  var at = 0.0
  try unit.allocateRenderResources()
  said("silent before a key", try most(unit, from: &at) == 0)
  unit.scheduleMIDIEventBlock?(AUEventSampleTimeImmediate, 0, 3, [0x90, 57, 100])
  let loud = try most(unit, from: &at)
  said("a key is heard: \(loud)", loud > 0.01)

  let quick = try await quickNumbers(kind)
  said("numbers in quick turn stay as set: \(quick.wrong.count) wrong in \(quick.rounds) rounds \(quick.wrong.prefix(3))", quick.rounds > 5 && quick.wrong.isEmpty)

  let view: NSViewController? = await withCheckedContinuation { done in unit.requestViewController { done.resume(returning: $0) } }
  said("it has a window", view != nil)
  guard let view else { return }
  let window = NSWindow(contentRect: NSRect(x: 60, y: 60, width: 980, height: 600), styleMask: [.titled, .resizable], backing: .buffered, defer: false)
  window.title = "Chromesthesia"
  // In a view of the host's, as Logic does it: the host says how large the plug-in is.
  let room = NSView(frame: NSRect(x: 0, y: 0, width: 980, height: 600))
  window.contentView = room
  view.view.frame = room.bounds
  view.view.autoresizingMask = [.width, .height]
  room.addSubview(view.view)
  NSApplication.shared.activate(ignoringOtherApps: true)
  window.makeKeyAndOrderFront(nil)
  try await picture(of: window, "PlugIn-1-wide")
  unit.currentPreset = unit.factoryPresets?[7]
  // As wide as a phone, in a window of its own: the first one keeps the size it opened with.
  let phone = AUAudioUnitViewConfiguration(width: 390, height: 640, hostHasController: false)
  said("it takes a phone's size", unit.supportedViewConfigurations([phone]) == [0])
  unit.select(phone)
  try await Task.sleep(for: .seconds(1))
  view.view.removeFromSuperview()
  let narrow = NSWindow(contentRect: NSRect(x: 60, y: 60, width: 390, height: 640), styleMask: [.titled], backing: .buffered, defer: false)
  narrow.title = "Chromesthesia"
  view.view.autoresizingMask = []
  view.view.frame = NSRect(x: 0, y: 0, width: 390, height: 640)
  narrow.contentView?.addSubview(view.view)
  window.orderOut(nil)
  narrow.makeKeyAndOrderFront(nil)
  said("a key is heard with the window open", try most(unit, from: &at) > 0.001)
  try await picture(of: narrow, "PlugIn-2-narrow")
  said("its window can be narrow: \(view.view.frame.size) in \(narrow.frame.size)", view.view.frame.width == 390)
  unit.deallocateRenderResources()
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
Task { @MainActor in
  do { if CommandLine.arguments.count > 2 { try await forTheStore(CommandLine.arguments[2]) } else { try await use() } } catch { said("\(error)", false) }
  exit(Told.isGood ? 0 : 1)
}
Task { @MainActor in
  try? await Task.sleep(for: .seconds(120))
  said("it answers within 120 s", false)
  exit(1)
}
app.run()
