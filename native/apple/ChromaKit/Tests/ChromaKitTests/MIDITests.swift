import Foundation
import Synchronization
import Testing
@testable import ChromaKit

/// What the web app makes of the same knobs and keys (scripts/native-midi-check.mjs).
private struct Web: Decodable {
  struct Turn: Decodable {
    let learn, free, move: String?, to: Double?, cc, ch, data: Int?
    let set: [String: Double], waiting: [String]
  }
  struct Bound: Decodable { let cc: Int, ch: Int? }
  struct Turns: Decodable { let bound, synced: Bool, start: [String: Double], lines: [Turn], bindings: [String: Bound] }
  struct Key: Decodable { struct Is: Decodable { let root: Int, scale: String?, freq: Double }; let held: [Int], pressed: Int, key: Is }
  let turns: [Turns], keys: [Key]

  static func says() throws -> Web {
    var root = URL(filePath: #filePath)
    for _ in 0..<6 { root.deleteLastPathComponent() }
    return try JSONDecoder().decode(Web.self, from: Data(contentsOf: root.appending(path: "scripts/fixtures/native-midi.json")))
  }
}

@Test func knobsTurnAsOnTheWeb() throws {
  let targets = MIDITable.web.targets
  for (n, turns) in try Web.says().turns.enumerated() {
    var knobs = turns.bound ? MIDIKnobs() : MIDIKnobs(bindings: [:]), values = turns.start
    for (k, line) in turns.lines.enumerated() {
      var set: [String: Double] = [:]
      if let id = line.learn { knobs.learning = id }
      else if let id = line.free { knobs.bind(id, to: nil) }
      else if let id = line.move { values[id] = line.to }
      else if let cc = line.cc, let channel = line.ch, let data = line.data {
        knobs.turn(cc: cc, channel: channel, to: data, among: targets, steps: turns.synced ? ["scanSpeed": 0.25] : [:]) { values[$0.id] } set: { set[$0.id] = $1 }
        values.merge(set) { $1 }
      }
      let same = Set(set.keys) == Set(line.set.keys) && set.allSatisfy { abs($1 - (line.set[$0] ?? .nan)) < 1e-6 }
      let waiting = targets.filter { t in values[t.id].map { knobs.isWaiting(t, at: $0) } ?? false }.map(\.id)
      try #require(same && waiting == line.waiting, "list \(n), line \(k): set \(set), on the web \(line.set); waiting \(waiting), on the web \(line.waiting)")
    }
    #expect(knobs.bindings == turns.bindings.mapValues { MIDIKnobs.Binding(cc: $0.cc, channel: $0.ch) })
  }
}

@Test func keysAndChordsPickTheWebsKey() throws {
  for k in try Web.says().keys {
    let key = MIDIKey(held: k.held, pressed: k.pressed)
    #expect(key.root == k.key.root && key.scale == k.key.scale && abs(key.hertz - k.key.freq) < 1e-6, "\(k.held)")
  }
}

@Test func aKnobReachesTheEffectThatIsThere() throws {
  let engine = Engine(sampleRate: 48000), first = try #require(MIDITarget.all.first { $0.id == "character1" })
  #expect(engine.value(of: first) == nil, "no effect, and still a slider")
  engine.choose(3, in: EffectSlot.all[0])
  #expect(engine.value(of: first) == 0.5)
}

/// Two seconds of moving notes. `heard` is when the first sample is, by the host's clock.
private func play(_ engine: Engine, heard: Double, _ each: (Int) -> Void = { _ in }) throws {
  engine.load(Patch(name: "Moving", fields: ["formulaX": "w * (0.5 + 0.48 * Math.sin(t * 9 + i * 0.7))", "formulaY": "h * (0.5 + 0.48 * Math.cos(t * 7 + i * 1.3))"]))
  engine.setPicture(try #require(Pixels(quarters(blueGreen: 0.5), filling: 2)))
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 480), right = left
  for n in 0..<200 {
    if n == 190 { engine.setPlaying(false) }
    engine.render(left: &left, right: &right, frames: 480, heardAt: heard + Double(n) / 100)
    each(n)
  }
}

@Test func theEngineSendsItsNotes() throws {
  let engine = Engine(sampleRate: 48000)
  engine.sendMIDI(.one, channel: 4)
  var on = Set<UInt8>(), notes = 0, last = 0.0
  try play(engine, heard: 1000) { n in
    engine.takeMIDI { m in
      #expect(m.at >= 1000 + Double(n) / 100 - 0.011 && m.at < 1000.1 + Double(n) / 100, "a note at \(m.at) in buffer \(n)")
      last = max(last, m.at)
      switch m.bytes.0 {
      case 0x94: notes += 1; #expect(on.insert(m.bytes.1).inserted)
      case 0x84: #expect(on.remove(m.bytes.1) != nil)
      default: Issue.record("\(m.bytes) is no note on channel 5")
      }
    }
  }
  #expect(notes > 20)
  #expect(on.isEmpty, "still held")
  #expect(last < 1002)
}

/// One engine's clock through the system's MIDI to another that follows it.
@Test func theTempoCrossesToAnotherApp() async throws {
  let name = "ChromaKit clock \(UInt32.random(in: 0...UInt32.max))", heard = Mutex<[UInt8]>([])
  let app = MIDIPorts(name: name), other = MIDIPorts(name: "\(name), other"), leads = Engine(sampleRate: 48000), follows = Engine(sampleRate: 48000)
  other.onMessage = { m in if m.from == name, m.status >= 0xf0 { heard.withLock { $0.append(m.status) } } }
  app.refusals = 2 // the system doesn't answer at first, as on a device that has just started: asked once, there was no MIDI until the next launch
  app.open(); other.open()
  defer { app.close(); other.close() }
  func until(_ what: String, _ done: () -> Bool) async throws {
    for _ in 0..<1500 { if done() { return }; try await Task.sleep(for: .milliseconds(20)) }
    try #require(Bool(false), "waited 30 s until \(what)")
  }
  other.follow(.device(name), with: follows)
  app.send(leads, to: .apps, clock: true)
  try await until("each sees the other") { app.state.isSending && other.state.inputs.contains(name) }
  // The clock is begun on the thread that sends, a moment after that.
  try await Task.sleep(for: .milliseconds(200))
  #expect(follows.clockTempo == nil)
  leads[.named("bpm")] = 133
  leads.setPlaying(true)
  var left = [Float](repeating: 0, count: 480), right = left
  let from = HostClock.now + 0.3
  for n in 0..<200 {
    if n == 190 { leads.setPlaying(false) }
    leads.render(left: &left, right: &right, frames: 480, heardAt: from + Double(n) / 100)
  }
  try await until("Stop has crossed") { heard.withLock { $0.contains(0xfc) } }
  #expect(heard.withLock { $0 } == [0xfa, 0xfc])
  let tempo = try #require(follows.clockTempo)
  #expect(abs(tempo - 133) < 1, "133 beats a minute arrive as \(tempo)")
}

/// Through the system's own MIDI, as another app does it: one end sends to the other.
@Test func notesAndKnobsCrossToAnotherApp() async throws {
  struct Seen { var app: [MIDIPorts.Message] = [], other: [MIDIPorts.Message] = [] }
  let seen = Mutex(Seen()), name = "ChromaKit test \(UInt32.random(in: 0...UInt32.max))"
  let app = MIDIPorts(name: name), other = MIDIPorts(name: "\(name), other")
  app.onMessage = { m in seen.withLock { $0.app.append(m) } }
  other.onMessage = { m in if m.from == name { seen.withLock { $0.other.append(m) } } }
  let engine = Engine(sampleRate: 48000), silent = Engine(sampleRate: 48000)
  app.open(); other.open()
  defer { app.close(); other.close() }
  func until(_ what: String, _ done: () -> Bool) async throws {
    for _ in 0..<1500 { if done() { return }; try await Task.sleep(for: .milliseconds(20)) }
    try #require(Bool(false), "waited 30 s until \(what)")
  }
  try await until("each sees the other") { other.state.inputs.contains(name) && other.state.outputs.contains(name) && !app.state.inputs.contains(name) && !app.state.outputs.contains(name) }

  // The app's notes, to whoever listens to it. Dated ahead by the time it takes to render them all.
  app.send(engine, to: .apps)
  engine.sendMIDI(.one, channel: 0)
  try await until("the app sends") { app.state.isSending }
  try play(engine, heard: HostClock.now + 0.5)
  func notes(_ status: UInt8) -> Int { seen.withLock { $0.other.filter { $0.status == status }.count } }
  try await until("the last note has crossed") { notes(0x90) > 20 && notes(0x90) == notes(0x80) }
  // The moment they came, against the moment they were for.
  let early = seen.withLock { $0.other.map { $0.arrived - $0.at }.min() ?? 0 }
  #expect(early > -0.05, "a note came \(-early) s before its time")

  // A knob of another app's, to this one.
  other.send(silent, to: .device(name))
  try await until("the other sends") { other.state.isSending }
  other.give([0xb0, 74, 99])
  try await until("the knob has crossed") { seen.withLock { $0.app.contains { $0.status == 0xb0 && $0.a == 74 && $0.b == 99 } } }

  // Rendering stops in the middle of a note, as in a phone call.
  let before = notes(0x80)
  engine.sendMIDI(.one, channel: 0)
  engine.setPlaying(true)
  var left = [Float](repeating: 0, count: 480), right = left
  engine.render(left: &left, right: &right, frames: 480, heardAt: HostClock.now + 0.05)
  try await until("a note is held") { notes(0x90) > notes(0x80) }
  app.letGo()
  try await until("it is let go of") { notes(0x90) == notes(0x80) && notes(0x80) > before }
}
