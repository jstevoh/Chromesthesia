#if DEBUG && os(iOS)
import AVFoundation
import CoreAudioKit
import SwiftUI

/// For PlugInTests, with `--host-plug-in`: the app as a host of its own plug-in, as GarageBand would be. It looks for it in
/// the system's list, runs it in a process of its own, holds a key, shows its window, and says on one line what came of it.
struct PlugInCheck: View {
  static var isAsked: Bool { CommandLine.arguments.contains("--host-plug-in") }
  @State private var said = "waiting"
  @State private var window: UIViewController?

  var body: some View {
    VStack(spacing: 0) {
      Text(verbatim: said).font(.caption2.monospaced()).foregroundStyle(.white).padding(4).accessibilityIdentifier("plug-in-said")
      if let window { Hosted(controller: window) } else { Spacer() }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.black)
    .task {
      do { said = try await use() } catch { said = "failed: \(error)" }
    }
  }

  private func use() async throws -> String {
    func code(_ s: String) -> OSType { s.utf8.reduce(0) { $0 << 8 | OSType($1) } }
    let kind = AudioComponentDescription(componentType: code("aumu"), componentSubType: code("Chrm"), componentManufacturer: code("OmBr"), componentFlags: 0, componentFlagsMask: 0)
    // The system reads an app's plug-ins some seconds after it was put there.
    var found = 0
    for _ in 0..<60 {
      found = AVAudioUnitComponentManager.shared().components(matching: kind).count
      if found > 0 { break }
      try await Task.sleep(for: .seconds(1))
    }
    guard found == 1 else { return "failed: \(found) in the system's list" }
    let unit = try await AUAudioUnit.instantiate(with: kind, options: .loadOutOfProcess)
    let state = unit.fullState ?? [:]
    unit.fullState = state
    try unit.allocateRenderResources()
    var at = 0.0
    let before = try most(unit, from: &at)
    unit.scheduleMIDIEventBlock?(AUEventSampleTimeImmediate, 0, 3, [0x90, 57, 100])
    let held = try most(unit, from: &at)
    window = await withCheckedContinuation { done in unit.requestViewController { done.resume(returning: $0) } }
    // Rendered on, or its points would stand still in the picture.
    Task { @MainActor in while !Task.isCancelled { _ = try? most(unit, from: &at); try? await Task.sleep(for: .milliseconds(200)) } }
    return "done: controls \(unit.parameterTree?.allParameters.count ?? 0), presets \(unit.factoryPresets?.count ?? 0), song \(state["chromesthesia-sound"] == nil ? 0 : 1), before \(before), held \(held), window \(window == nil ? 0 : 1)"
  }

  /// Half a second in blocks of 512, and the loudest sample.
  private func most(_ unit: AUAudioUnit, from start: inout Double) throws -> Float {
    let format = unit.outputBusses[0].format, block = unit.renderBlock
    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 512), let sides = buffer.floatChannelData else { return 0 }
    var most: Float = 0
    for _ in 0..<Int(format.sampleRate / 1024) {
      var flags = AudioUnitRenderActionFlags(), stamp = AudioTimeStamp()
      stamp.mSampleTime = start
      stamp.mFlags = .sampleTimeValid
      buffer.frameLength = 512
      let status = block(&flags, &stamp, 512, 0, buffer.mutableAudioBufferList, nil)
      guard status == noErr else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
      for side in 0..<Int(format.channelCount) { for k in 0..<512 { most = max(most, abs(sides[side][k])) } }
      start += 512
    }
    return most
  }

  private struct Hosted: UIViewControllerRepresentable {
    let controller: UIViewController
    func makeUIViewController(context: Context) -> UIViewController { controller }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
  }
}
#endif
