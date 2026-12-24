import ChromaKit
import Observation
import SwiftUI

/// What is playing: the engine, the speakers, the patch and the picture. The one place the
/// screens change any of them.
@MainActor @Observable
final class Synth {
  private(set) var patch: Patch
  private(set) var isPlaying = false
  /// Why there is no sound, for the person to read.
  var trouble: String?
  private(set) var picture: Picture
  private(set) var formulas = ["", ""]
  private(set) var formulaTrouble: [String?] = [nil, nil]

  @ObservationIgnored let engine: Engine
  @ObservationIgnored private let output: AudioOutput
  /// Counts changes to the engine's numbers, so that the controls showing them follow.
  private var changes = 0
  /// The shape the picture is shown at, width over height.
  @ObservationIgnored private var shape = 1.0

  init() {
    let engine = Engine(sampleRate: 48000)
    self.engine = engine
    output = AudioOutput(engine: engine)
    patch = Patch.shipped.first ?? Patch(name: "Chromesthesia", fields: [:])
    picture = Picture.demos[0]
    load(patch)
    output.onStop = { [weak self] why in
      guard let self, isPlaying else { return }
      stop()
      trouble = why
    }
  }

  // MARK: Playing

  func toggle() { isPlaying ? stop() : play() }

  func play() {
    do {
      try output.start()
      engine.setPlaying(true)
      isPlaying = true
      trouble = nil
    } catch {
      trouble = "The sound could not start: \(error.localizedDescription)"
    }
  }

  func stop() {
    engine.setPlaying(false)
    isPlaying = false
    output.stopWhenQuiet()
  }

  // MARK: The patch

  /// The patches the engine can play.
  static let patches = Patch.shipped.filter { !$0.needsRack }

  func load(_ next: Patch) {
    patch = next
    engine.load(next)
    formulas = ["formulaX", "formulaY"].map { next.fields[$0] as? String ?? "" }
    formulaTrouble = [nil, nil]
    changes += 1
  }

  func step(_ by: Int) {
    let all = Self.patches, at = all.firstIndex { $0.id == patch.id } ?? 0
    guard !all.isEmpty else { return }
    load(all[(at + by + all.count) % all.count])
  }

  /// One of the engine's numbers, for every voice at once where each has its own.
  func binding(_ key: String) -> Binding<Double> {
    let parameter = Parameter.named(key)
    return Binding {
      _ = self.changes
      return self.engine[parameter]
    } set: { value in
      self.engine.together { for voice in 0..<parameter.count { self.engine[parameter, voice] = value } }
      self.changes += 1
    }
  }
  func toggle(_ key: String) -> Binding<Bool> {
    let number = binding(key)
    return Binding { number.wrappedValue >= 0.5 } set: { number.wrappedValue = $0 ? 1 : 0 }
  }
  func choice(_ key: String) -> Binding<Int> {
    let number = binding(key)
    return Binding { Int(number.wrappedValue) } set: { number.wrappedValue = Double($0) }
  }

  func setFormula(_ text: String, axis: Engine.Axis) {
    let i = Int(axis.rawValue)
    formulas[i] = text
    do throws(Engine.FormulaError) {
      try engine.setFormula(text, for: axis)
      formulaTrouble[i] = nil
    } catch { formulaTrouble[i] = error.why }
  }

  // MARK: The picture

  func show(_ next: Picture) {
    if next != picture { picture.live?.end() }
    picture = next
    next.live?.start(filling: shape) { [engine] in engine.setPicture($0) }
    sample()
  }
  /// The view has a new shape, so other parts of the picture show.
  func shown(at size: CGSize) {
    guard size.width > 0, size.height > 0 else { return }
    shape = size.width / size.height
    picture.live?.shape = shape
    sample()
  }
  private func sample() {
    if let image = picture.image(for: shape), let pixels = Pixels(image, filling: shape) { engine.setPicture(pixels) }
  }
}
