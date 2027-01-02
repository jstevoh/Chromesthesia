import ChromaKit
import Foundation
import Observation
import SwiftUI

/// The app's MIDI: knobs move its controls, a keyboard picks the key, and the points play their
/// notes on a synth or into another app. Its settings belong to the device, not to a patch.
@MainActor @Observable
final class Midi {
  enum Channel: Hashable { case one(Int), each }
  private struct Kept: Codable {
    var output = MIDIPorts.Output.none, mode = Engine.MIDIMode.one, channel = 0, keys = true, bindings = MIDIKnobs.usual
    var leader: MIDIPorts.Output?, sendsClock: Bool? // newer than the others: not in every device's file
  }

  private(set) var state = MIDIPorts.State()
  /// What a keyboard last chose.
  private(set) var key: MIDIKey?
  private var knobs: MIDIKnobs
  private var kept: Kept { didSet { if let data = try? JSONEncoder().encode(kept) { UserDefaults.standard.set(data, forKey: Self.place) } } }

  private static let place = "midi"
  @ObservationIgnored private let synth: Synth
  @ObservationIgnored private let ports = MIDIPorts(name: "Chromesthesia")
  @ObservationIgnored private var arrived: [MIDIPorts.Message] = []
  @ObservationIgnored private var down: [String: Int] = [:]
  @ObservationIgnored private var chord: Task<Void, Never>?
  @ObservationIgnored private var stopping: Task<Void, Never>?

  init(_ synth: Synth) {
    self.synth = synth
    let kept = UserDefaults.standard.data(forKey: Self.place).flatMap { try? JSONDecoder().decode(Kept.self, from: $0) } ?? Kept()
    self.kept = kept
    knobs = MIDIKnobs(bindings: kept.bindings)
    // Through the main queue, which keeps them in order.
    ports.onChange = { [weak self] state in DispatchQueue.main.async { MainActor.assumeIsolated { self?.changed(to: state) } } }
    ports.onMessage = { [weak self] message in DispatchQueue.main.async { MainActor.assumeIsolated { self?.hear(message) } } }
    ports.open()
    send()
    ports.follow(leader, with: synth.engine)
    synth.onStop.append { [weak self] in self?.stopped() }
  }

  // MARK: Out

  var output: MIDIPorts.Output {
    get { kept.output }
    set { kept.output = newValue; send(); play() } // the new one starts with the notes that sound now
  }
  var channel: Channel {
    get { kept.mode == .each ? .each : .one(kept.channel) }
    set {
      switch newValue {
      case .each: kept.mode = .each
      case .one(let n): kept.mode = .one; kept.channel = n
      }
      play()
    }
  }
  private func play() { synth.engine.sendMIDI(state.isSending ? kept.mode : .off, channel: kept.channel) }
  private func send() { ports.send(synth.engine, to: output, clock: sendsClock && canSendClock) }
  private func changed(to next: MIDIPorts.State) {
    state = next
    play()
  }
  /// The engine ends its notes at Stop. After a phone call it isn't asked for samples any more, and can't.
  private func stopped() {
    stopping?.cancel()
    stopping = Task {
      try? await Task.sleep(for: .seconds(1))
      if !Task.isCancelled, !synth.isPlaying { ports.letGo() }
    }
  }
  /// The app ends: no note may stay on.
  func close() { ports.close() }

  // MARK: One tempo with others

  /// Whose clock leads this app.
  var leader: MIDIPorts.Output {
    get { kept.leader ?? MIDIPorts.Output.none }
    set { kept.leader = newValue; ports.follow(newValue, with: synth.engine); send() }
  }
  var sendsClock: Bool {
    get { kept.sendsClock ?? false }
    set { kept.sendsClock = newValue; send() }
  }
  /// Whoever leads isn't sent a clock back: the two would run after each other.
  var canSendClock: Bool { output != .none && output != leader }

  // MARK: In

  var setsKey: Bool {
    get { kept.keys }
    set { kept.keys = newValue; down = [:] }
  }

  /// A knob sends faster than the screen draws: what comes within a frame is worked through at once.
  private func hear(_ message: MIDIPorts.Message) {
    arrived.append(message)
    guard arrived.count == 1 else { return }
    Task {
      try? await Task.sleep(for: .milliseconds(12))
      let all = arrived
      arrived = []
      for m in all { take(m) }
    }
  }

  private func take(_ m: MIDIPorts.Message) {
    switch m.status & 0xf0 {
    case 0xf0: // the leader's Start, Continue and Stop
      if m.status == 0xfc { if synth.isPlaying { synth.stop() } } else if !synth.isPlaying { synth.play() }
    case 0xb0:
#if DEBUG
      if m.a == 119, m.b == 119 { return ports.joinAKeyboard() } // UITests/MidiTests.swift
#endif
      let wasLearning = knobs.learning != nil, engine = synth.engine
      knobs.turn(cc: Int(m.a), channel: Int(m.status & 15), to: Int(m.b), steps: engine[.named("isScanSpeedSynced")] >= 0.5 ? ["scanSpeed": 0.25] : [:]) {
        engine.value(of: $0)
      } set: {
        synth.binding($0.parameter.key, $0.nth).wrappedValue = $1
      }
      if wasLearning { kept.bindings = knobs.bindings }
    case 0x90, 0x80:
      guard setsKey, !isOwn(m) else { return }
      let id = "\(m.from ?? "")|\(m.status & 15)|\(m.a)"
      if m.status & 0xf0 == 0x80 || m.b == 0 { down[id] = nil; return }
      down[id] = Int(m.a)
      let pressed = Int(m.a), held = Array(down.values)
      chord?.cancel()
      chord = Task { // until the rest of a chord's keys have landed
        try? await Task.sleep(for: .milliseconds(30))
        if !Task.isCancelled { play(MIDIKey(held: held, pressed: pressed)) }
      }
    default: break
    }
  }
  /// The app's own notes may come back, down a loop. They are not a player's keys.
  private func isOwn(_ m: MIDIPorts.Message) -> Bool {
    switch output {
    case .none: false
    case .apps: m.from == nil
    case .device(let name): m.from == name
    }
  }

  private func play(_ next: MIDIKey) {
    key = next
    synth.binding("rootNoteIndex").wrappedValue = Double(next.root)
    if let scale = next.scale, let nth = Parameter.named("scaleName").choices.firstIndex(of: scale) { synth.binding("scaleName").wrappedValue = Double(nth) }
    synth.binding("baseFreq").wrappedValue = next.hertz
    synth.binding("isScaleLocked").wrappedValue = 1
  }

  // MARK: Knobs

  func knob(for target: MIDITarget) -> Int? { knobs.bindings[target.id]?.cc }
  func isLearning(_ target: MIDITarget) -> Bool { knobs.learning == target.id }
  func learn(_ target: MIDITarget) { knobs.learning = isLearning(target) ? nil : target.id }
  func stopLearning() { if knobs.learning != nil { knobs.learning = nil } }
  func free(_ target: MIDITarget) { knobs.bind(target.id, to: nil); kept.bindings = knobs.bindings }
  func useUsualKnobs() { knobs = MIDIKnobs(); kept.bindings = knobs.bindings }

  /// What there is to say of a control, under its name.
  func note(on target: MIDITarget) -> (text: String, isAsking: Bool)? {
    let at = synth.binding(target.parameter.key, target.nth).wrappedValue // read here, so that the screen follows it
    guard synth.engine.value(of: target) != nil else { return ("No effect here", false) }
    if knob(for: target) != nil, knobs.isWaiting(target, at: at) { return ("Turn to its value", true) }
    guard let slot = EffectSlot.all.first(where: { $0.sliders == target.parameter }) else { return nil }
    return (slot.effects[Int(synth.engine[slot.chooser])].sliders[target.nth], false)
  }
}
