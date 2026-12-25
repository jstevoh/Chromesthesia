import ChromaKit
import Observation
import SwiftUI

/// What is playing: the engine, the speakers, the patch and the picture. The one place the
/// screens change any of them.
@MainActor @Observable
final class Synth {
  private(set) var patch: Patch
  private(set) var isPlaying = false
  /// Play was pressed and the system has not given the speakers yet.
  private(set) var isWaiting = false
  /// The shipped drone that was chosen last, if any.
  private(set) var drone: Drone?
  /// The shipped sequence that was chosen last, if any.
  private(set) var sequence: StepSequence?
  /// What the sequencer's four voices are called.
  private(set) var voiceNames: [String] = []
  /// Something for the person to read: why there is no sound, or what was opened.
  var trouble: String?
  private(set) var picture: Picture
  /// A video that a pad asked for, until it is open.
  @ObservationIgnored private var coming: (name: String, opening: Task<Void, Never>)?
  /// The points' colours and the picture's filter. A patch keeps them, so they are part of what is saved.
  var look = Look() {
    didSet {
      guard look != oldValue else { return }
      changes += 1
      onLook(look.filter != oldValue.filter)
    }
  }
  /// Which parts of the points are drawn: this device's, in no patch.
  var shows = Shows() {
    didSet {
      shows.keep()
      onLook(false)
    }
  }
  /// The picture on a projector or in a window of its own.
  let showing = Show()
  /// What lies on the picture, in the window: no note's name is written there. Read as the points are drawn, so nothing watches it.
  @ObservationIgnored var clear: [String: CGRect] = [:]
  private(set) var formulas = ["", ""]
  private(set) var formulaTrouble: [String?] = [nil, nil]

  @ObservationIgnored let engine: Engine
  @ObservationIgnored private let output: AudioOutput
  /// How often the points were drawn, for the UI tests.
  @ObservationIgnored private(set) var drawings = 0
  /// Seconds of sound a busy device has dropped, for the UI test.
  var missed: Double { output.missed }
  /// Seconds of sound the speakers have taken, for the UI test.
  var played: Double { output.played() }
  @ObservationIgnored private var drawnAt = 0.0
  func draws(at time: Double) -> Bool {
    if time != drawnAt { drawings += 1 }
    drawnAt = time
    return true
  }
  /// What the points are drawn from.
  func scan() -> Scan {
    #if DEBUG
    if let held { return held }
    #endif
    return engine.scan()
  }
  #if DEBUG
  /// A moment that stands still, for the App Store's pictures (StoreScene.swift).
  @ObservationIgnored var held: Scan?
  #endif
  /// Counts changes to the engine's numbers, so that the controls showing them follow.
  private var changes = 0 { didSet { onChange() } }
  /// How many of them are in the file the app opens on next time.
  @ObservationIgnored private var kept = 0
  /// The shape the picture is shown at, width over height.
  @ObservationIgnored private(set) var shape = 1.0
  /// Stop was pressed: for the recorder, and for MIDI, whose notes must end too.
  @ObservationIgnored var onStop: [() -> Void] = []
  /// For the recorder: the picture or its shape changed.
  @ObservationIgnored var onPicture: () -> Void = {}
  /// For the plug-in: a control or the patch changed.
  @ObservationIgnored var onChange: () -> Void = {}
  /// The plug-in's: its picture keeps one shape, or a song would sound otherwise in a window of another size.
  @ObservationIgnored private var keepsShape = false
  /// The look changed, and whether that is how the picture is shown.
  @ObservationIgnored var onLook: (_ isPicture: Bool) -> Void = { _ in }

  /// The app's: it opens on the sound it was left on.
  convenience init() {
    self.init(Engine(sampleRate: 48000))
    if let last = LastSound.own() {
      engine.device = last.device
      start(last.patch, leftAt: last.sound)
    } else { start(patch) }
    kept = changes // a first visit keeps nothing until something is changed
  }
  /// The plug-in's, for an engine that its host plays already.
  convenience init(_ engine: Engine, playing last: LastSound, _ picture: Picture, shape: Double) {
    self.init(engine)
    self.shape = shape
    keepsShape = true
    isPlaying = true
    follow(last, picture)
  }
  private init(_ engine: Engine) {
    self.engine = engine
    output = AudioOutput(engine: engine)
    patch = Patch.shipped.first ?? Patch(name: "Chromesthesia", fields: [:])
    picture = Picture.demos[0]
    if let its = picture.palette { look.suit(its) }
    output.onStop = { [weak self] why in
      guard let self, isPlaying else { return }
      stop()
      trouble = why
    }
    output.onRestart = { [weak self] in (self?.picture.live as? Movie)?.makeAgain() }
  }

  // MARK: Playing

  func toggle() { isPlaying ? stop() : play() }

  func play() {
    trouble = nil
    isPlaying = true
    isWaiting = true
    engine.setPlaying(true)
    output.start { [weak self] why in
      guard let self, isPlaying else { return }
      isWaiting = false
      guard let why else { return }
      stop()
      trouble = "The sound could not start: \(why)"
    }
  }

  func stop() {
    engine.setPlaying(false)
    isPlaying = false
    isWaiting = false
    output.stopWhenQuiet()
    for tell in onStop { tell() }
  }
  /// Gives all that goes to the speakers to `ear` too, until it is called with nil.
  func listen(_ ear: Speakers.Ear?) { output.listen(ear) }

  // MARK: The patch

  func load(_ next: Patch) { start(next.keepingDrone(of: sound)) }
  /// `left` is the patch with its controls as they were left.
  private func start(_ next: Patch, leftAt left: Patch? = nil, isLoaded: Bool = false) {
    let now = left ?? next
    patch = next
    drone = now.drone
    if let its = Look(fields: now.fields) { look = its }
    sequence = now.sequence
    voiceNames = Patch.voiceNames(in: now.fields)
    if !isLoaded { engine.load(now) }
    formulas = [now.formula(.x), now.formula(.y)]
    formulaTrouble = [nil, nil]
    changes += 1
  }

  /// Shows what the engine was given by someone else: a plug-in's host.
  func follow(_ last: LastSound, _ picture: Picture) {
    self.picture = picture
    start(last.patch, leftAt: last.sound, isLoaded: true)
  }
  /// Someone else moved a control.
  func moved() { changes += 1 }

  /// The patch with every control as it is now, to save or to send.
  var sound: Patch {
    _ = changes
    var now = engine.sound(of: patch)
    if let drone { now = now.named(after: drone) }
    if let sequence { now = now.named(after: sequence) }
    var fields = now.fields
    for (i, key) in ["formulaX", "formulaY"].enumerated() where formulaTrouble[i] == nil { fields[key] = formulas[i] }
    fields.merge(look.fields) { $1 }
    return Patch(id: now.id, name: now.name, about: now.about, trim: now.trim, fields: fields)
  }
  /// Whether a control has moved since the patch was loaded or saved. The look doesn't count: it
  /// changes with the picture too, and a patch is first of all a sound.
  var isMoved: Bool {
    _ = changes
    return engine.isMoved(from: patch) || drone != patch.drone || sequence != patch.sequence || formulas != [patch.formula(.x), patch.formula(.y)]
  }
  /// What is playing was saved, or has another name now. The sound goes on as it is.
  func saved(as next: Patch) {
    patch = next
    changes += 1
  }

  /// Keeps the sound on this device, for the app to open on. Called once a second and when the
  /// app is left; it writes only if something changed.
  func keep() {
    guard changes != kept else { return }
    kept = changes
    LastSound(patch: patch, sound: sound, device: engine.device).keep()
  }

  /// The patch before or after the one that plays, in the order of the browser.
  func step(_ by: Int, among all: [Patch] = Patch.inOrder) {
    let at = all.firstIndex { $0.id == patch.id } ?? 0
    guard !all.isEmpty else { return }
    load(all[(at + by + all.count) % all.count])
  }

  /// One of the engine's numbers, for every voice at once where each has its own, or the `nth` alone.
  func binding(_ key: String, _ nth: Int? = nil) -> Binding<Double> {
    let parameter = Parameter.named(key), places = nth.map { $0..<($0 + 1) } ?? 0..<parameter.count
    return Binding {
      _ = self.changes
      return self.engine[parameter, places.lowerBound]
    } set: { value in
      self.engine.together { for place in places { self.engine[parameter, place] = value } }
      self.changes += 1
    }
  }
  /// The effect in a slot. A new one starts with its sliders where they usually are.
  func effect(in slot: EffectSlot) -> Binding<Int> {
    let number = binding(slot.chooser.key)
    return Binding { Int(number.wrappedValue) } set: {
      self.engine.choose($0, in: slot)
      self.changes += 1
    }
  }
  func play(_ next: Drone) {
    engine.play(next, after: drone)
    drone = next
    if next.kind == .scene { // it has a sequence of its own
      sequence = nil
      voiceNames = Patch.voiceNames(in: next.fields)
    }
    changes += 1
  }
  func play(_ next: StepSequence) {
    engine.play(next, after: sequence)
    sequence = next
    voiceNames = Patch.voiceNames(in: next.fields)
    changes += 1
  }
  func shuffleSteps() {
    var chance = SystemRandomNumberGenerator()
    engine.shuffleSteps(by: &chance)
    changes += 1
  }
  /// The engine has changed its own steps, as it does in Generative mode.
  func followSteps() { changes += 1 }
  var isDroneOn: Binding<Bool> {
    let number = binding("isDroneEnabled")
    return Binding { number.wrappedValue >= 0.5 } set: {
      self.engine.setDrone($0)
      self.changes += 1
    }
  }
  /// Whether edges, texture and the size of areas play a part in the sound (ChromaKit/Surface.swift).
  var hearsSurface: Binding<Bool> {
    Binding {
      _ = self.changes
      return self.engine.hearsSurface
    } set: {
      self.engine.hearSurface($0, else: self.patch)
      self.changes += 1
    }
  }
  /// What makes the sound from the picture, by its name in a patch.
  var mode: String {
    _ = changes
    return engine.mode
  }
  /// The picture's main colors, as the engine found them.
  var colors: [PictureColor] {
    _ = changes
    _ = picture
    return engine.colors()
  }
  func toggle(_ key: String, _ nth: Int? = nil) -> Binding<Bool> {
    let number = binding(key, nth)
    return Binding { number.wrappedValue >= 0.5 } set: { number.wrappedValue = $0 ? 1 : 0 }
  }
  func choice(_ key: String) -> Binding<Int> {
    let number = binding(key)
    return Binding { Int(number.wrappedValue) } set: { number.wrappedValue = Double($0) }
  }

  /// Moves the points along another path.
  func play(_ path: [String]) {
    for (axis, text) in zip([Engine.Axis.x, .y], path) { setFormula(text, axis: axis) }
  }
  func setFormula(_ text: String, axis: Engine.Axis) {
    let i = Int(axis.rawValue)
    formulas[i] = text
    changes += 1
    do throws(Engine.FormulaError) {
      try engine.setFormula(text, for: axis)
      formulaTrouble[i] = nil
    } catch { formulaTrouble[i] = error.why }
  }

  // MARK: The look

  /// Whether the points sound at all, or only the drone.
  var playsPoints: Bool {
    _ = changes
    return engine[.named("isSynthMatrixEnabled")] >= 0.5
  }
  var legend: Legend {
    _ = changes
    return engine.legend(isLive: picture.live != nil)
  }
  var colourCircle: (arcs: [Legend.Arc], isEven: Bool) {
    _ = changes
    return engine.colourCircle()
  }

  /// How the points are drawn now.
  var style: PointStyle {
    var style = PointStyle(look, size: binding("scanPointSize").wrappedValue)
    (style.points, style.lines, style.names) = (shows.points, shows.lines, shows.names)
    #if os(iOS)
    style.calm = UIAccessibility.isReduceMotionEnabled
    #else
    style.calm = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
    #endif
    return style
  }
  /// Not in a plug-in: a song would sound otherwise while its window is open.
  var drifts: Bool { isPlaying && look.drifts && !keepsShape }
  /// One step of the drift. As on the web, how closely the notes keep to the scale drifts with the look.
  func driftOn() {
    var chance = SystemRandomNumberGenerator()
    look.driftOn(by: &chance)
    let scale = binding("quantizeAmount")
    scale.wrappedValue = min(1, max(0, ((scale.wrappedValue + .random(in: -0.025...0.025) * look.drift) * 100).rounded() / 100))
  }

  // MARK: The picture

  /// A video's own sound goes through the scanner's effects first; it holds for the next video too.
  var isVideoThroughEffects = false { didSet { (picture.live as? Movie)?.isThroughEffects = isVideoThroughEffects } }

  /// A picture that nobody has seen, and a sound for it when asked, as the web's "I'm Feeling Lucky".
  func surprise(withSound: Bool) async throws {
    guard let image = await GeneratedArt.new() else { throw LiveTrouble("The picture could not be made.") }
    try Task.checkCancellation()
    if withSound {
      if let patch = Patch.shipped.filter({ $0.id != self.patch.id }).randomElement() { load(patch) }
      if isDroneOn.wrappedValue { isDroneOn.wrappedValue = false }
      if let palette = Look.offered.palettes.randomElement() { look.choose(palette) }
      if !isPlaying { play() }
    }
    show(Picture(name: "New Picture", image: image))
  }

  /// The next of ours, pictures and then videos, for a pad on stage. After one of the person's own comes the first.
  func nextPicture() {
    let names = Picture.demos.map(\.name) + Picture.films.map(\.name), at = names.firstIndex(of: coming?.name ?? picture.name) ?? -1, next = (at + 1) % names.count
    coming?.opening.cancel()
    coming = nil
    guard next >= Picture.demos.count else { return show(Picture.demos[next]) }
    let film = Picture.films[next - Picture.demos.count], before = picture
    coming = (film.name, Task {
      let opened = try? await Picture.film(film)
      if Task.isCancelled { opened?.live?.end(); return } // pressed again: another one comes
      coming = nil
      guard let opened else { return trouble = "That could not be opened." }
      if picture == before { show(opened) } else { opened.live?.end() } // something else was chosen by hand
    })
  }

  func show(_ next: Picture) {
    if next != picture { picture.live?.end() }
    picture = next
    if let its = next.palette { look.suit(its) }
    if let movie = next.live as? Movie {
      movie.counts(played: output.played)
      movie.isThroughEffects = isVideoThroughEffects
      movie.sounds(through: engine)
    }
    next.live?.start(filling: shape) { [engine] in engine.setFrame($0) }
    sample()
  }
  /// The view has a new shape, so other parts of the picture show.
  func shown(at size: CGSize) {
    guard !keepsShape, size.width > 0, size.height > 0 else { return }
    shape = size.width / size.height
    picture.live?.shape = shape
    sample()
  }
  private func sample() {
    if let image = picture.image(for: shape), let pixels = Pixels(image, filling: shape) { engine.setPicture(pixels) }
    onPicture()
  }
}

/// What is drawn of the points, kept on this device.
struct Shows: Equatable {
  var points = true, lines = true, names = true
  /// Open or closed by the person. Until then the screen's height decides.
  var legend: Bool?

  private static let place = "shows"
  init() {
    #if DEBUG
    if CommandLine.arguments.contains("--first-visit") { UserDefaults.standard.removeObject(forKey: Self.place) } // for the UI tests
    #endif
    guard let data = UserDefaults.standard.data(forKey: Self.place), let kept = try? JSONDecoder().decode([String: Bool].self, from: data) else { return }
    points = kept["points"] ?? true
    lines = kept["lines"] ?? true
    names = kept["names"] ?? true
    legend = kept["legend"]
  }
  func keep() {
    var kept = ["points": points, "lines": lines, "names": names]
    kept["legend"] = legend
    UserDefaults.standard.set(try? JSONEncoder().encode(kept), forKey: Self.place)
  }
}
